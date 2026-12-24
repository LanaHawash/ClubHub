import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import {
  certificateActors,
  openCertificateApp,
  type Actors,
} from './helpers/certificate-workflow';
import {
  assertConnectedTestDatabase,
  assertSafeTestDatabaseUrl,
} from './helpers/test-database-safety';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import { BoardAppointmentsService } from '../src/modules/clubs/board-appointments.service';
import { StudentCvService } from '../src/modules/student-cv/student-cv.service';
import { StudentCvSourcesService } from '../src/modules/student-cv/student-cv-sources.service';
import { createEmptyStudentCvContent as empty } from '../src/modules/student-cv/student-cv.types';

jest.setTimeout(30000);
type Tx = Prisma.TransactionClient;
type Group = keyof ReturnType<typeof empty>['verifiedSelections'];
let app: INestApplication,
  p: PrismaService,
  cv: StudentCvService,
  sources: StudentCvSourcesService,
  f: Actors,
  me: string,
  sid: string;
beforeAll(async () => {
  assertSafeTestDatabaseUrl();
  app = await openCertificateApp();
  p = app.get(PrismaService);
  cv = app.get(StudentCvService);
  sources = app.get(StudentCvSourcesService);
});
beforeEach(async () => {
  await assertConnectedTestDatabase(p);
  f = await certificateActors(app);
  me = f.students[0];
  sid = await sources.getStudentId(me);
});
afterEach(() => jest.restoreAllMocks());
function input(group?: Group, ...ids: string[]) {
  const content = empty();
  if (group)
    content.verifiedSelections[group] = ids.map((sourceId) => ({ sourceId }));
  return { content, version: 0 };
}
type Input = ReturnType<typeof input>;
const row = (studentId = sid) =>
  p.studentCvDraft.findUnique({ where: { studentId } });
const member = (studentId = sid, clubId = f.primary.id) =>
  p.membership.create({
    data: {
      studentId,
      clubId,
      activatedAt: new Date(Date.now() - 86400000),
      expiresAt: new Date(Date.now() + 86400000),
    },
  });
const board = () =>
  p.boardAppointment.create({
    data: {
      studentId: sid,
      clubId: f.primary.id,
      position: 'Chair',
      startDate: new Date('2020-01-01'),
    },
  });
async function present(issue = false, peer = false) {
  const r = await f.fixture();
  if (peer) {
    const other = await r.add(f.students[1]);
    await f.mark(r.id, other.id).expect(200);
  }
  await f.mark(r.id, r.attendee.id).expect(200);
  await f.finalize(r.id);
  if (issue) await f.issue(r.id).expect(200);
  const mark = await p.attendance.findFirstOrThrow({
    where: { registrationId: r.attendee.id },
  });
  return { ...r, mark, selection: input('eventAttendances', mark.id) };
}
const history = (registrationId: string) => ({
  registrationId,
  generation: 2,
  revision: 2,
  kind: 'CONFIRMED' as const,
  snapshot: {},
  transitionKey: randomUUID(),
});
function atRead(n: number, action: (tx: Tx) => Promise<unknown>) {
  let count = 0;
  const read = sources.getSources.bind(sources);
  return jest
    .spyOn(sources, 'getSources')
    .mockImplementation(async (id, tx) => {
      const result = await read(id, tx);
      if (++count === n) {
        if (!tx) throw Error('missing transaction');
        await action(tx);
      }
      return result;
    });
}
// The first read finishes before discovery. Mutations here are committed
// independently before the CV transaction acquires any evidence locks.
async function rejectBefore(
  dto: Input,
  change: () => Promise<unknown>,
  status = 400,
) {
  const hook = atRead(1, change);
  await expect(cv.saveDraft(me, dto)).rejects.toMatchObject(
    status === 400
      ? { status, response: { code: 'STUDENT_CV_SOURCE_UNAVAILABLE' } }
      : { status },
  );
  expect(hook).toHaveBeenCalled();
  expect(await row()).toBeNull();
}
type Change = (tx: Tx) => Promise<unknown>;
type Options = {
  service?: StudentCvService;
  rollback?: boolean;
  independent?: boolean;
  lifecycle?: () => Promise<unknown>;
};
// Observe the transaction that actually obstructs the writer. The writer
// reads the draft after its statement, before its own independent commit.
async function contend(dto: Input, change: Change, opts: Options = {}) {
  let writer: Promise<void> | undefined,
    finished = false,
    error: unknown,
    blocked = false,
    seen: number | null | undefined,
    entered = false;
  const fault = Error('forced rollback after draft write');
  if (opts.rollback)
    jest
      .spyOn(
        cv as unknown as {
          validateStoredContent(x: unknown): Promise<unknown>;
        },
        'validateStoredContent',
      )
      .mockRejectedValueOnce(fault);
  const hook = atRead(2, async (tx) => {
    entered = true;
    let pid: number | undefined;
    const work = opts.lifecycle
      ? opts.lifecycle().then(async () => {
          seen = (await row())?.version ?? null;
        })
      : p.$transaction(
          async (other) => {
            const [identity] = await other.$queryRaw<
              { id: number; db: string; ns: string }[]
            >`SELECT pg_backend_pid() id,current_database() db,current_schema() ns`;
            expect(identity).toMatchObject({
              db: 'clubhub_test',
              ns: 'public',
            });
            pid = identity.id;
            await other.$executeRawUnsafe("SET LOCAL lock_timeout = '4s'");
            await change(other);
            seen =
              (
                await other.studentCvDraft.findUnique({
                  where: { studentId: sid },
                })
              )?.version ?? null;
          },
          { timeout: 6500 },
        );
    writer = work
      .catch((e) => {
        error = e;
      })
      .finally(() => {
        finished = true;
      });
    const deadline = Date.now() + 3000;
    while (!finished && !blocked) {
      if (Date.now() > deadline)
        throw Error('writer neither completed nor waited for CV');
      const rows = await tx.$queryRaw<
        { pid: number }[]
      >`SELECT DISTINCT pid FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))`;
      blocked = rows.some((x) => opts.lifecycle || x.pid === pid);
    }
  });
  try {
    const save = (opts.service ?? cv).saveDraft(me, dto);
    if (opts.rollback) await expect(save).rejects.toBe(fault);
    else
      await expect(save).resolves.toMatchObject({
        version: 1,
        content: dto.content,
      });
  } finally {
    await writer;
    hook.mockRestore();
  }
  if (error) throw error;
  expect(entered).toBe(true);
  const saved = await row();
  if (opts.rollback) expect(saved).toBeNull();
  else expect(saved).toMatchObject({ version: 1, content: dto.content });
  return { blocked, seen, stored: saved?.version ?? null };
}
async function protectedSave(dto: Input, change: Change, opts: Options = {}) {
  const observed = await contend(dto, change, opts);
  expect(observed).toEqual({
    blocked: !opts.independent,
    seen: opts.rollback || opts.independent ? null : 1,
    stored: opts.rollback ? null : 1,
  });
}
describe('defensive account and evidence writes', () => {
  const accountChanges = {
    'A1/A2/A5 disable': { status: 'DISABLED' },
    'A3 role': { role: 'SUPERVISOR' },
    'A3 unlink': { universityStudentId: null },
  } as const;
  for (const [label, data] of Object.entries(accountChanges)) {
    const mutate = (tx: Tx) => tx.account.update({ where: { id: me }, data });
    it(label + ' before locks', async () =>
      rejectBefore(input(), () => mutate(p), 403),
    );
    it(label + ' after locks', async () => {
      await protectedSave(input(), mutate);
      expect(await p.account.findUnique({ where: { id: me } })).toMatchObject(
        data,
      );
      await expect(
        cv.saveDraft(me, { ...input(), version: 1 }),
      ).rejects.toMatchObject({ status: 403 });
      expect((await row())?.version).toBe(1);
    });
  }
  it('A3 relink to another student before locks', async () => {
    const s = await p.universityStudent.create({
      data: {
        majorId: f.admin.student.majorId,
        fullName: 'Other',
        email: randomUUID() + '@example.org',
        universityId: randomUUID().slice(0, 9),
      },
    });
    await rejectBefore(
      input(),
      () =>
        p.account.update({
          where: { id: me },
          data: { universityStudentId: s.id },
        }),
      403,
    );
    expect(await row(s.id)).toBeNull();
  });
  it('A4 linked student delete waits before the foreign key refuses it', async () => {
    await protectedSave(input(), async (tx) => {
      await tx.$executeRawUnsafe('SAVEPOINT student_delete');
      await expect(
        tx.universityStudent.delete({ where: { id: sid } }),
      ).rejects.toMatchObject({ code: 'P2003' });
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT student_delete');
    });
    expect(await sources.getStudentId(me)).toBe(sid);
  });
  it('A4 student update waits and linked deletion is restricted', async () => {
    await protectedSave(input(), (tx) =>
      tx.universityStudent.update({
        where: { id: sid },
        data: { fullName: 'Later' },
      }),
    );
    await expect(
      p.universityStudent.delete({ where: { id: sid } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect((await row())?.version).toBe(1);
  });
  for (const group of ['memberships', 'boardAppointments'] as const) {
    const membership = group === 'memberships';
    const prepare = async () => {
      const { id } = await (membership ? member() : board());
      const where = { id };
      return {
        dto: input(group, id),
        remove: (tx: Tx) =>
          membership
            ? tx.membership.delete({ where })
            : tx.boardAppointment.delete({ where }),
        transfer: (tx: Tx) =>
          membership
            ? tx.membership.update({
                where,
                data: { studentId: f.collaborator.student.id },
              })
            : tx.boardAppointment.update({
                where,
                data: { studentId: f.collaborator.student.id },
              }),
        future: (tx: Tx) =>
          membership
            ? tx.membership.update({
                where,
                data: { activatedAt: new Date(Date.now() + 3600000) },
              })
            : tx.boardAppointment.update({
                where,
                data: { startDate: new Date('2099-01-01') },
              }),
      };
    };
    for (const action of ['remove', 'transfer', 'future'] as const) {
      it(
        (membership ? 'B1' : 'B3') +
          '/B5 ' +
          group +
          ' ' +
          action +
          ' before locks',
        async () => {
          const x = await prepare();
          await rejectBefore(x.dto, () => x[action](p));
        },
      );
      it(
        (membership ? 'B2' : 'B4') +
          '/B5 ' +
          group +
          ' ' +
          action +
          ' after locks',
        async () => {
          const x = await prepare();
          await protectedSave(x.dto, x[action]);
        },
      );
    }
  }
  it('B6 unselected membership remains independently writable', async () => {
    const chosen = await member(),
      other = await member(sid, f.partner.id);
    await protectedSave(
      input('memberships', chosen.id),
      (tx) => tx.membership.delete({ where: { id: other.id } }),
      { independent: true },
    );
  });
  for (const mode of ['delete', 'modify'] as const) {
    for (const kind of ['attendance', 'certificate'] as const) {
      const cert = kind === 'certificate';
      async function prepare() {
        const r = await present(cert),
          id = cert ? (await f.rows(r.id))[0].id : r.mark.id;
        const change = (tx: Tx) =>
          cert
            ? mode === 'delete'
              ? tx.certificate.delete({ where: { id } })
              : tx.certificate.update({ where: { id }, data: { snapshot: {} } })
            : mode === 'delete'
              ? tx.attendance.delete({ where: { id } })
              : tx.attendance.update({
                  where: { id },
                  data: { status: 'NOT_RECORDED' },
                });
        return {
          dto: input(cert ? 'certificates' : 'eventAttendances', id),
          change,
        };
      }
      it(
        (cert ? 'C1' : 'C3') + ' ' + kind + ' ' + mode + ' before locks',
        async () => {
          const x = await prepare();
          await rejectBefore(x.dto, () => x.change(p));
        },
      );
      it(
        (cert ? 'C2' : 'C3') + ' ' + kind + ' ' + mode + ' after locks',
        async () => {
          const x = await prepare();
          await protectedSave(x.dto, x.change);
        },
      );
    }
  }
  for (const field of [
    'owner',
    'generation',
    'participation',
    'snapshot',
  ] as const) {
    it(
      (field === 'snapshot' ? 'C5' : 'C4') + ' ' + field + ' after locks',
      async () => {
        const r = await present(true);
        const dto = input('certificates', (await f.rows(r.id))[0].id);
        await protectedSave(dto, (tx) =>
          field === 'snapshot'
            ? tx.event.update({
                where: { id: r.id },
                data: { attendanceFinalizationSnapshot: {} },
              })
            : tx.eventRegistration.update({
                where: { id: r.attendee.id },
                data:
                  field === 'owner'
                    ? { accountId: f.students[1] }
                    : field === 'generation'
                      ? { generation: 3 }
                      : { participationType: 'ORGANIZER' },
              }),
        );
      },
    );
  }
  it('C4 owner transfer before locks', async () => {
    const r = await present();
    await rejectBefore(r.selection, () =>
      p.eventRegistration.update({
        where: { id: r.attendee.id },
        data: { accountId: f.students[1] },
      }),
    );
  });
  it('C10 invalid unselected certificate leaves independent presence valid', async () => {
    const r = await present(true);
    await p.certificate.update({
      where: { registrationId: r.attendee.id },
      data: { snapshot: {} },
    });
    expect((await cv.getSources(me)).certificates).toHaveLength(0);
    await cv.saveDraft(me, r.selection);
    expect((await row())?.content).toEqual(r.selection.content);
  });
});

async function historical(publication: boolean) {
  const r = await present(),
    eventId = r.id;
  const snapshot = {
    eventId,
    revision: 2,
    title: 'Original',
    category: r.event.category,
    startsAt: r.event.startsAt!.toISOString(),
    endsAt: r.event.endsAt!.toISOString(),
    startDate: r.event.startDate!.toISOString().slice(0, 10),
    endDate: r.event.endDate!.toISOString().slice(0, 10),
  };
  const revision = (v: number) =>
    p.eventRevision.create({
      data: {
        eventId,
        baseRevision: v - 1,
        proposedRevision: v,
        round: 1,
        state: 'APPLIED',
        createdById: f.admin.account.id,
        snapshot: { ...snapshot, revision: v },
      },
    });
  await revision(3);
  const decision = (
    reviewerType: 'SUPERVISOR' | 'DEANSHIP',
    reviewerKey: string,
  ) => ({
    eventId,
    round: 1,
    revision: 2,
    reviewerKey,
    reviewerType,
    coveredClubIds: [f.primary.id],
    proposalSnapshot: snapshot,
    status: 'APPROVED' as const,
    decidedAt: r.event.publishedAt,
  });
  let id: string;
  if (publication) {
    await p.eventApproval.create({ data: decision('SUPERVISOR', 'S') });
    id = (await p.eventApproval.create({ data: decision('DEANSHIP', 'D') })).id;
  } else id = (await revision(2)).id;
  await p.event.update({
    where: { id: eventId },
    data: { revision: 3, title: 'New' },
  });
  expect((await cv.getSources(me)).eventAttendances).toMatchObject([
    { eventTitle: 'Original' },
  ]);
  return { ...r, proof: id, decision };
}
// These defensive edits model database repair or drift, not public endpoints.
describe('defensive historical evidence and phantom writes', () => {
  it('C6 applied revision waits', async () => {
    const r = await historical(false);
    await protectedSave(r.selection, (tx) =>
      tx.eventRevision.update({
        where: { id: r.proof },
        data: { snapshot: {} },
      }),
    );
  });
  it('C7 existing initial approval waits', async () => {
    const r = await historical(true);
    await protectedSave(r.selection, (tx) =>
      tx.eventApproval.update({
        where: { id: r.proof },
        data: { status: 'REJECTED' },
      }),
    );
  });
  it('C8 history waits', async () => {
    const r = await present(),
      h = await p.eventRegistrationHistory.create({
        data: history(r.attendee.id),
      });
    await protectedSave(r.selection, (tx) =>
      tx.eventRegistrationHistory.update({
        where: { id: h.id },
        data: { snapshot: { accountId: f.students[1] } },
      }),
    );
  });
  it('C8 existing withdrawal waits', async () => {
    const r = await present(),
      w = await p.eventWithdrawalRequest.create({
        data: {
          registrationId: r.attendee.id,
          generation: 2,
          requestedById: me,
          kind: 'VOLUNTARY',
          deadlineAt: new Date(Date.now() + 60000),
        },
      });
    await protectedSave(r.selection, (tx) =>
      tx.eventWithdrawalRequest.update({
        where: { id: w.id },
        data: { reason: 'later' },
      }),
    );
  });
  async function phantom(dto: Input, change: Change, service = cv) {
    const result = await contend(dto, change, { service });
    const remaining = (await cv.getSources(me)).eventAttendances;
    expect(remaining).toEqual([]);
    expect(result).toEqual({ blocked: true, seen: 1, stored: 1 });
  }
  it('C9 new applied successor cannot suppress an initial publication proof', async () => {
    const r = await historical(true);
    // A parallel predecessor changes the terminal base revision of the chain.
    await phantom(r.selection, (tx) =>
      tx.eventRevision.create({
        data: {
          eventId: r.id,
          baseRevision: 1,
          proposedRevision: 2,
          round: 1,
          state: 'APPLIED',
          createdById: f.admin.account.id,
          snapshot: {},
        },
      }),
    );
  });
  it('C9 history inserted after the scan must be protected if final validation reads it', async () => {
    const r = await present();
    const read = sources.getStudentId.bind(sources);
    let calls = 0;
    const id = randomUUID();
    jest
      .spyOn(sources, 'getStudentId')
      .mockImplementation(async (account, tx) => {
        if (++calls === 2)
          await p.eventRegistrationHistory.create({
            data: { ...history(r.attendee.id), id },
          });
        return read(account, tx);
      });
    await phantom(r.selection, (tx) =>
      tx.eventRegistrationHistory.update({
        where: { id },
        data: { snapshot: { accountId: f.students[1] } },
      }),
    );
  });
  it('C9 new conflicting publication reviewer cannot invalidate the proof before commit', async () => {
    const r = await historical(true);
    await phantom(r.selection, (tx) =>
      tx.eventApproval.create({
        data: { ...r.decision('SUPERVISOR', 'extra'), status: 'REJECTED' },
      }),
    );
  });
  it('C9 new inconsistent registration history cannot invalidate attendance before commit', async () => {
    const r = await present();
    await phantom(r.selection, (tx) =>
      tx.eventRegistrationHistory.create({
        data: {
          ...history(r.attendee.id),
          snapshot: { accountId: f.students[1] },
        },
      }),
    );
  });
  it('C9 reassociating an inconsistent history row cannot invalidate attendance before commit', async () => {
    const r = await present(),
      other = await f.fixture();
    const h = await p.eventRegistrationHistory.create({
      data: { ...history(other.attendee.id), snapshot: { eventId: other.id } },
    });
    await phantom(r.selection, (tx) =>
      tx.eventRegistrationHistory.update({
        where: { id: h.id },
        data: { registrationId: r.attendee.id },
      }),
    );
  });
  // Pause at the first SQL row lock, after all three discovery queries.
  function onDiscovery(action: () => Promise<unknown>) {
    let done = false;
    const db = p.$extends({
      query: {
        async $queryRaw({ args, query }) {
          const sql = Array.isArray(args) ? String(args[0]) : args.sql;
          if (!done && sql.includes('FROM "Club"')) {
            done = true;
            await action();
          }
          return query(args);
        },
      },
    });
    return new StudentCvService(db as unknown as PrismaService, sources);
  }
  it('B5 ownership change after discovery prevents update and retains prior version', async () => {
    await cv.saveDraft(me, input());
    const prior = await row();
    const m = await member();
    const service = onDiscovery(() =>
      p.membership.update({
        where: { id: m.id },
        data: { studentId: f.collaborator.student.id },
      }),
    );
    await expect(
      service.saveDraft(me, { ...input('memberships', m.id), version: 1 }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'STUDENT_CV_SOURCE_UNAVAILABLE' },
    });
    expect(await row()).toEqual(prior);
  });
  it('B5 reassociated membership locks its new club', async () => {
    const m = await member();
    const service = onDiscovery(() =>
      p.membership.update({
        where: { id: m.id },
        data: { clubId: f.partner.id },
      }),
    );
    const result = await contend(
      input('memberships', m.id),
      (tx) =>
        tx.club.update({
          where: { id: f.partner.id },
          data: { name: 'Moved ' + randomUUID() },
        }),
      { service },
    );
    expect(
      (await p.membership.findUniqueOrThrow({ where: { id: m.id } })).clubId,
    ).toBe(f.partner.id);
    expect(result).toEqual({ blocked: true, seen: 1, stored: 1 });
  });
  it('C9 moved registration locks the new finalization record', async () => {
    const a = await present(),
      b = await f.fixture();
    const original = await f.read(a.id);
    const service = onDiscovery(() =>
      p.$transaction([
        p.eventRegistration.delete({ where: { id: b.attendee.id } }),
        p.event.update({
          where: { id: b.id },
          data: {
            attendanceFinalizedAt: original.attendanceFinalizedAt,
            attendanceFinalizedByAccountId:
              original.attendanceFinalizedByAccountId,
            attendanceFinalizationSnapshot:
              original.attendanceFinalizationSnapshot as Prisma.InputJsonValue,
          },
        }),
        p.eventRegistration.update({
          where: { id: a.attendee.id },
          data: { eventId: b.id },
        }),
      ]),
    );
    const observed = await contend(
      a.selection,
      (tx) =>
        tx.event.update({
          where: { id: b.id },
          data: { attendanceFinalizationSnapshot: {} },
        }),
      { service },
    );
    expect(
      (
        await p.eventRegistration.findUniqueOrThrow({
          where: { id: a.attendee.id },
        })
      ).eventId,
    ).toBe(b.id);
    expect((await cv.getSources(me)).eventAttendances).toEqual([]);
    expect(observed).toEqual({ blocked: true, seen: 1, stored: 1 });
  });
});
function prismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('injected ' + code, {
    code,
    clientVersion: Prisma.prismaVersion.client,
    meta,
  });
}
describe('atomicity and retry', () => {
  for (const version of [0, 1]) {
    it(
      (version ? 'D2' : 'D1') +
        '/D3/D5/D6 rollback releases evidence and permits another save',
      async () => {
        const m = await member(),
          dto = input('memberships', m.id);
        if (version) await cv.saveDraft(me, input());
        dto.version = version;
        const original = await row();
        const fault = Error('response failed');
        jest
          .spyOn(
            cv as unknown as {
              validateStoredContent(x: unknown): Promise<unknown>;
            },
            'validateStoredContent',
          )
          .mockRejectedValueOnce(fault);
        await expect(cv.saveDraft(me, dto)).rejects.toBe(fault);
        expect(await row()).toEqual(original);
        await p.$transaction(async (tx) => {
          const rows = await tx.$queryRaw<
            unknown[]
          >`SELECT id FROM "Membership" WHERE id=${m.id}::uuid FOR UPDATE NOWAIT`;
          expect(rows).toHaveLength(1);
        });
        await cv.saveDraft(me, dto);
        expect(await row()).toMatchObject({
          version: version + 1,
          content: dto.content,
        });
      },
    );
  }
  it('D4 commit releases locks for queued writers', async () => {
    const m = await member();
    await protectedSave(input('memberships', m.id), (tx) =>
      tx.membership.delete({ where: { id: m.id } }),
    );
    expect(await p.membership.findUnique({ where: { id: m.id } })).toBeNull();
  });
  it('D5 queued mutation sees no draft after rollback', async () => {
    const m = await member();
    await protectedSave(
      input('memberships', m.id),
      (tx) => tx.membership.delete({ where: { id: m.id } }),
      { rollback: true },
    );
  });
  for (const [name, code, times] of [
    ['D7 third attempt succeeds', 'P2034', 2],
    ['D8 non-retryable error escapes', 'P2025', 1],
    ['D9 retries exhausted', 'P2034', 3],
  ] as const) {
    it(name, async () => {
      let calls = 0;
      const failure = prismaError(code);
      const db = p.$extends({
        query: {
          studentCvDraft: {
            async create({ query, args }) {
              const created = await query(args);
              if (++calls <= times) throw failure;
              return created;
            },
          },
        },
      });
      const save = new StudentCvService(
        db as unknown as PrismaService,
        sources,
      ).saveDraft(me, input());
      if (times === 2)
        await expect(save).resolves.toMatchObject({ version: 1 });
      else await expect(save).rejects.toBe(failure);
      expect(calls).toBe(times === 2 ? 3 : times);
      expect((await row())?.version ?? null).toBe(times === 2 ? 1 : null);
    });
  }
});

describe('concurrent saves', () => {
  async function pair(left: Input, right: Input, other = me, service = cv) {
    const read = sources.getSources.bind(sources),
      counts = new Map<number, number>();
    let release!: () => void;
    const barrier = new Promise<void>((ok) => {
      release = ok;
    });
    let arrivals = 0;
    jest.spyOn(sources, 'getSources').mockImplementation(async (id, tx) => {
      if (!tx) throw Error('no save transaction');
      const data = await read(id, tx);
      const [session] = await tx.$queryRaw<
        { pid: number }[]
      >`SELECT pg_backend_pid() pid`;
      const n = (counts.get(session.pid) ?? 0) + 1;
      counts.set(session.pid, n);
      if (n === 2) {
        if (++arrivals === 2) release();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            barrier,
            new Promise<never>((_, fail) => {
              timer = setTimeout(
                () => fail(Error('both protected reads must overlap')),
                3000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      return data;
    });
    left.content.personalDetails.summary = 'left';
    right.content.personalDetails.summary = 'right';
    const results = await Promise.allSettled([
      service.saveDraft(me, left),
      service.saveDraft(other, right),
    ]);
    expect(counts.size).toBe(2);
    expect(arrivals).toBe(2);
    if (other === me) {
      const success = results.filter((x) => x.status === 'fulfilled');
      expect(success).toHaveLength(1);
      expect(
        results.find((x) => x.status === 'rejected')?.reason,
      ).toMatchObject({
        status: 409,
        response: { code: 'STUDENT_CV_VERSION_CONFLICT' },
      });
      const winner = results[0].status === 'fulfilled' ? left : right;
      const persisted = await row();
      expect(persisted?.version).toBe(winner.version + 1);
      // JSONB omits undefined optional DTO fields. Compare exact submitted JSON
      // to JSONB and the complete rehydrated response to the successful DTO.
      expect(persisted?.content).toStrictEqual(winner.content);
      expect(await cv.getDraft(me)).toStrictEqual(success[0].value);
    } else {
      for (const [i, id] of [me, other].entries()) {
        expect(results[i].status).toBe('fulfilled');
        expect(await row(await sources.getStudentId(id))).toMatchObject({
          version: 1,
          content: i ? right.content : left.content,
        });
      }
    }
  }
  it('E1/E8 first save winner persists', async () => pair(input(), input()));
  it('E2/E8 update winner persists', async () => {
    await cv.saveDraft(me, input());
    await pair({ ...input(), version: 1 }, { ...input(), version: 1 });
  });
  it('E3 independent drafts overlap', async () =>
    pair(input(), input(), f.students[1]));
  it('E4 same club shared by two savers', async () => {
    const a = await member(),
      b = await member(await sources.getStudentId(f.students[1]));
    await pair(
      input('memberships', a.id),
      input('memberships', b.id),
      f.students[1],
    );
  });
  it('E5 same event shared by two savers', async () => {
    const r = await present(false, true);
    const [other] = await sources.getEventAttendances(f.students[1]);
    await pair(
      r.selection,
      input('eventAttendances', other.sourceId),
      f.students[1],
    );
  });
  it('E6/E8 reverse membership order in competing saves', async () => {
    const a = await member(),
      b = await member(sid, f.partner.id);
    await pair(
      input('memberships', a.id, b.id),
      input('memberships', b.id, a.id),
    );
  });
  it('E6 opposite input order produces identical sorted SQL lock traces', async () => {
    const ids = [(await member()).id, (await member(sid, f.partner.id)).id];
    const traces: string[][] = [[], []];
    let index = 0;
    const db = p.$extends({
      query: {
        async $queryRaw({ args, query }) {
          const sql = Array.isArray(args) ? String(args[0]) : args.sql;
          if (sql.includes('FOR SHARE'))
            traces[index].push(
              String(Array.isArray(args) ? args[1] : args.values[0]),
            );
          return query(args);
        },
      },
    });
    const svc = new StudentCvService(db as unknown as PrismaService, sources);
    await svc.saveDraft(me, input('memberships', ...ids));
    index++;
    const reverse = { ...input('memberships', ...ids.reverse()), version: 1 };
    await svc.saveDraft(me, reverse);
    const expected = [
      ...[f.primary.id, f.partner.id].sort(),
      ...ids.sort(),
      me,
      sid,
    ];
    expect(traces).toEqual([expected, expected]);
    expect(await row()).toMatchObject({ version: 2, content: reverse.content });
  });
  it('E7 actual board termination waits for CV commit', async () => {
    const a = await board();
    await protectedSave(input('boardAppointments', a.id), async () => {}, {
      lifecycle: () =>
        app.get(BoardAppointmentsService).end(a.id, '', f.deanId),
    });
    expect(
      (await p.boardAppointment.findUniqueOrThrow({ where: { id: a.id } }))
        .endedAt,
    ).toBeInstanceOf(Date);
  });
  it('E7 actual certificate issuance waits for CV commit', async () => {
    const r = await present();
    await protectedSave(r.selection, async () => {}, {
      lifecycle: async () => f.issue(r.id).expect(200),
    });
    expect(await f.rows(r.id)).toHaveLength(1);
  });
});
describe('unique error classification', () => {
  const key = 'StudentCvDraft_studentId_key';
  const adapter = (constraint: object, table = 'StudentCvDraft') => ({
    driverAdapterError: {
      cause: {
        kind: 'UniqueConstraintViolation',
        originalCode: '23505',
        table,
        constraint,
      },
    },
  });
  const cases: [string, Record<string, unknown> | undefined, boolean][] = [
    [
      'F1 target fields',
      { modelName: 'StudentCvDraft', target: ['studentId'] },
      true,
    ],
    ['F1 target index', { target: key }, true],
    ['F2 primary key', { target: ['id'] }, false],
    [
      'F3 unrelated model',
      { modelName: 'Membership', target: ['studentId'] },
      false,
    ],
    ['F4 absent', undefined, false],
    ['F4 unknown', { target: ['id', 'studentId'] }, false],
    ['F1 adapter index', adapter({ index: key }), true],
    ['F1 adapter fields', adapter({ fields: ['studentId'] }), true],
    [
      'F2 adapter primary key',
      adapter({ index: 'StudentCvDraft_pkey' }),
      false,
    ],
    [
      'F3 adapter foreign model',
      adapter({ fields: ['studentId'] }, 'Membership'),
      false,
    ],
    ['F4 adapter unknown', adapter({}), false],
    ['F5 unrelated error', { target: key }, false],
  ];
  it.each(cases)('%s', async (label, meta, conflict) => {
    const failure = prismaError(
      label.startsWith('F5') ? 'P2003' : 'P2002',
      meta,
    );
    const db = p.$extends({
      query: {
        studentCvDraft: {
          async create() {
            throw failure;
          },
        },
      },
    });
    const save = new StudentCvService(
      db as unknown as PrismaService,
      sources,
    ).saveDraft(me, input());
    if (conflict)
      await expect(save).rejects.toMatchObject({
        status: 409,
        response: { code: 'STUDENT_CV_VERSION_CONFLICT' },
      });
    else await expect(save).rejects.toBe(failure);
    expect(await row()).toBeNull();
  });
  it('F1/F2 real adapter reports distinct student and primary key constraints', async () => {
    await cv.saveDraft(me, input());
    const draft = await row();
    const other = await sources.getStudentId(f.students[1]);
    for (const [studentId, id, index] of [
      [sid, randomUUID(), key],
      [other, draft!.id, 'StudentCvDraft_pkey'],
    ]) {
      await expect(
        p.studentCvDraft.create({ data: { studentId, id, content: {} } }),
      ).rejects.toMatchObject({
        code: 'P2002',
        meta: {
          driverAdapterError: {
            cause: { kind: 'UniqueConstraintViolation', constraint: { index } },
          },
        },
      });
    }
    expect(await row(other)).toBeNull();
    expect(await row()).toEqual(draft);
  });
});
