import { type INestApplication, InternalServerErrorException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EventReminderProducer } from '../src/shared/notifications/event-reminder.producer';
import { Prisma } from '../src/generated/prisma/client';
import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';
import { CertificateChromiumRendererService } from '../src/modules/events/certificate-chromium-renderer.service';
import { CertificatePdfService } from '../src/modules/events/certificate-pdf.service';
import { EventAttendanceAccessService } from '../src/modules/events/event-attendance-access.service';
import { EventCertificatesService } from '../src/modules/events/event-certificates.service';
import { EventRosterService } from '../src/modules/events/event-roster.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { unavailable } from './helpers/certificate-pdf';
import { v2 } from './helpers/certificate-rendering-samples';
import { certificateActors, openCertificateApp, type Actors } from './helpers/certificate-workflow';
import { customCertificate } from './helpers/custom-certificate';
import { assertConnectedTestDatabase, assertSafeTestDatabaseUrl } from './helpers/test-database-safety';

jest.setTimeout(120_000);

function signal() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

describe('Certificate issuance between preparation and commit', () => {
  let app: INestApplication;
  let f: Actors;
  const design = customCertificate('Concurrency workshop');
  // Issuance discards the bytes. Keep the real version dispatcher in the path.
  const bytes = Buffer.from('controlled renderer result');
  const intercept = () => jest.spyOn(app.get(CertificateChromiumRendererService), 'render')
    .mockResolvedValue(bytes);
  let render: ReturnType<typeof intercept>;

  beforeAll(async () => {
    assertSafeTestDatabaseUrl();
    app = await openCertificateApp();
    await assertConnectedTestDatabase(app.get(PrismaService));
  });

  beforeEach(async () => {
    f = await certificateActors(app);
    render = intercept();
  });

  afterEach(() => { jest.restoreAllMocks(); });

  async function ready() {
    const fixture = await f.fixture();
    const { id, attendee, add } = fixture;
    const second = await add(f.students[1]);
    await f.edit(id, design).expect(200);
    await f.mark(id, attendee.id).expect(200);
    await f.mark(id, second.id).expect(200);
    expect((await f.finalize(id)).body.presentCount).toBe(2);
    return { ...fixture, second };
  }

  const issue = (id: string, service = app.get(EventCertificatesService)) =>
    service.issueCertificates(id, f.admin.account.id);

  async function verifyBatch(id: string, registrations: string[]) {
    const rows = await f.rows(id);
    const event = await f.read(id);
    expect(rows.map(row => row.registrationId).sort()).toEqual([...registrations].sort());
    expect(new Set(rows.map(row => row.certificateNumber)).size).toBe(registrations.length);
    expect(event.certificatesIssuedAt).toBeInstanceOf(Date);
    expect(event.certificatesIssuedByAccountId).toBe(f.admin.account.id);
    for (const row of rows) {
      const document = render.mock.calls.find(([doc]) => doc.id === row.id)?.[0];
      expect(document).toBeDefined();
      expect(row).toMatchObject({
        issuedAt: event.certificatesIssuedAt, issuedByAccountId: f.admin.account.id,
        templateVersion: v2, certificateNumber: document!.certificateNumber,
      });
      expect(row.snapshot).toMatchObject({
        version: 2, templateVersion: v2, certificateNumber: row.certificateNumber,
        issuedAt: row.issuedAt.toISOString(), certificateConfiguration: event.certificateConfiguration,
        recipient: { name: document!.recipientName },
        participation: { registrationId: row.registrationId, generation: row.generation },
        attendance: { id: row.attendanceId }, event: { id, title: event.title },
      });
      expect(document).toMatchObject({
        templateVersion: v2, issuedAt: row.issuedAt.toISOString(),
        event: { title: event.title }, certificateConfiguration: event.certificateConfiguration,
      });
    }
    return rows;
  }

  it('prompts the administrator before issuance and notifies each student exactly once after commit', async () => {
    const { id, attendee, second } = await ready();
    const db = app.get(PrismaService);
    const run = () => app.get(EventReminderProducer).processBatches(db, {
      now: new Date(), activationWatermark: new Date(Date.now() - 24 * 3600000),
    });
    const notices = () => db.eventNotification.findMany({
      where: { eventId: id, category: 'CERTIFICATE' },
    });
    await run();
    const before = await notices();
    expect(before).toEqual([expect.objectContaining({
      kind: 'EVENT_CERTIFICATES_READY', recipientAccountId: f.admin.account.id,
    })]);
    await issue(id);
    await verifyBatch(id, [attendee.id, second.id]);
    const committed = await notices();
    await issue(id);
    await run();
    expect((await notices()).map(row => row.id).sort()).toEqual(committed.map(row => row.id).sort());
    expect(committed.filter(row => row.kind !== 'EVENT_CERTIFICATES_READY')
      .map(row => row.recipientAccountId).sort()).toEqual(f.students.slice(0, 2).sort());
  });

  it('commits only the winning documents when two prepared batches finish in reverse order', async () => {
    const { id, attendee, second } = await ready();
    const entered = signal(), resume = signal();
    render.mockImplementationOnce(async () => {
      entered.release();
      await resume.promise;
      return bytes;
    });
    const first = issue(id);
    try {
      await Promise.race([entered.promise, first.then(() => { throw Error('No render barrier'); })]);
      const stalledId = render.mock.calls[0][0].id;
      await f.empty(id);
      const winner = await issue(id);
      expect(winner).toMatchObject({ alreadyIssued: false, issuedCount: 2 });
      const batch = await verifyBatch(id, [attendee.id, second.id]);
      expect(batch.map(row => row.id)).not.toContain(stalledId);
      resume.release();
      expect(await first).toEqual({ ...winner, alreadyIssued: true });
      expect(await f.rows(id)).toEqual(batch);
    } finally {
      resume.release();
      await Promise.allSettled([first]);
    }
  });

  it.each(['configuration', 'authorization', 'recipient', 'event'] as const)(
    'rechecks %s after rendering starts and refuses a stale commit', async change => {
      const { id, attendee, second } = await ready();
      const next = customCertificate('Edited while rendering');
      const entered = signal(), resume = signal();
      render.mockImplementationOnce(async () => {
        entered.release();
        await resume.promise;
        return bytes;
      });
      const pending = issue(id);
      try {
        await Promise.race([entered.promise, pending.then(() => { throw Error('No render barrier'); })]);
        await f.empty(id);
        if (change === 'configuration') {
          await f.edit(id, next).expect(200);
        } else if (change === 'authorization') {
          const assignment = await f.prisma.clubAdminAssignment.findFirstOrThrow({
            where: { clubId: f.primary.id, accountId: f.admin.account.id, revokedAt: null },
          });
          await app.get(ClubAdminAssignmentsService).revokeAdmin(f.primary.id, assignment.id, f.deanId);
        } else if (change === 'recipient') {
          // Defensive fixtures for mutable authoritative inputs, not event editing APIs.
          await f.prisma.account.update({
            where: { id: attendee.accountId },
            data: { universityStudent: { update: { fullName: 'Updated Recipient' } } },
          });
        } else {
          await f.prisma.event.update({ where: { id }, data: { title: 'Updated workshop' } });
        }
        resume.release();
        await expect(pending).rejects.toMatchObject(change === 'authorization'
          ? { status: 403 }
          : { status: 409, response: { code: 'CERTIFICATE_ISSUANCE_STATE_CHANGED' } });
        await f.empty(id);
        expect((await f.read(id)).certificateConfiguration).toEqual(change === 'configuration' ? next : design);
        if (change === 'authorization') return;

        render.mockClear();
        expect(await issue(id)).toMatchObject({ alreadyIssued: false, issuedCount: 2 });
        const batch = await verifyBatch(id, [attendee.id, second.id]);
        if (change === 'recipient') {
          expect(batch.find(row => row.registrationId === attendee.id)?.snapshot)
            .toMatchObject({ recipient: { name: 'Updated Recipient' } });
        }
        if (change === 'event') {
          for (const row of batch) expect(row.snapshot).toMatchObject({ event: { title: 'Updated workshop' } });
        }
      } finally {
        resume.release();
        await Promise.allSettled([pending]);
      }
    },
  );

  // Observe only this service's interactive transactions. Prisma still owns
  // the real transaction, locks, commit and rollback.
  function observedService(afterWrites?: (tx: Prisma.TransactionClient) => Promise<void>) {
    const trace: string[] = [];
    const db = {
      async $transaction<T>(
        callback: (tx: Prisma.TransactionClient) => Promise<T>,
        options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
      ) {
        trace.push('begin');
        try {
          const value = await f.prisma.$transaction(async tx => {
            const result = await callback(tx);
            if (afterWrites && result && typeof result === 'object' && 'alreadyIssued' in result) {
              await afterWrites(tx);
            }
            return result;
          }, options);
          trace.push('commit');
          return value;
        } catch (error) {
          trace.push('rollback');
          throw error;
        }
      },
    };
    const service = new EventCertificatesService(
      db as unknown as PrismaService, app.get(EventAttendanceAccessService),
      app.get(EventRosterService), app.get(CertificatePdfService),
    );
    render.mockImplementation(async () => { trace.push('render'); return bytes; });
    return { trace, service };
  }

  it('finishes preparation before either render and starts the write transaction afterwards', async () => {
    const { id } = await ready();
    const { service, trace } = observedService();
    expect((await issue(id, service)).issuedCount).toBe(2);
    expect(trace).toEqual(['begin', 'commit', 'render', 'render', 'begin', 'commit']);
  });

  it('rolls back a final P2034 after both writes and retries the identical prepared documents', async () => {
    const { id, attendee, second } = await ready();
    const attempts: string[][] = [];
    const { service, trace } = observedService(async tx => {
      const rows = await tx.certificate.findMany({
        where: { registration: { eventId: id } }, orderBy: { id: 'asc' },
      });
      expect(rows).toHaveLength(2);
      expect(await tx.event.findUniqueOrThrow({ where: { id } })).toMatchObject({
        certificatesIssuedAt: rows[0].issuedAt, certificatesIssuedByAccountId: f.admin.account.id,
      });
      attempts.push(rows.map(row => row.id));
      if (attempts.length === 1) {
        throw new Prisma.PrismaClientKnownRequestError('Simulated commit conflict', {
          code: 'P2034', clientVersion: Prisma.prismaVersion.client,
        });
      }
    });
    expect(await issue(id, service)).toMatchObject({ issuedCount: 2, alreadyIssued: false });
    expect(trace).toEqual(['begin', 'commit', 'render', 'render', 'begin', 'rollback', 'begin', 'commit']);
    const ids = (await verifyBatch(id, [attendee.id, second.id])).map(row => row.id);
    expect(attempts).toEqual([ids, ids]);
  });

  it('discards a partially rendered batch and regenerates every recipient on retry', async () => {
    const { id, attendee, second } = await ready();
    render.mockResolvedValueOnce(bytes).mockRejectedValueOnce(new InternalServerErrorException(unavailable));
    await expect(issue(id)).rejects.toMatchObject({ status: 500, response: unavailable });
    expect(render).toHaveBeenCalledTimes(2);
    await f.empty(id);
    const discarded = new Set(render.mock.calls.map(([doc]) => doc.id));
    render.mockClear();
    expect(await issue(id)).toMatchObject({ issuedCount: 2, alreadyIssued: false });
    expect(render).toHaveBeenCalledTimes(2);
    const rows = await verifyBatch(id, [attendee.id, second.id]);
    for (const row of rows) expect(discarded.has(row.id)).toBe(false);
  });

  it('issues 50 distinct frozen recipients and preserves the entire batch on replay', async () => {
    const { id, attendee, add } = await f.fixture();
    await f.prisma.event.update({ where: { id }, data: { capacity: 51 } });
    await f.edit(id, design).expect(200);
    const expected = new Map([[attendee.id, { accountId: attendee.accountId, name: 'Recipient 0' }]]);
    await add(f.students[1]); // Confirmed but absent.
    for (let index = 1; index < 50; index++) {
      const email = randomUUID() + '@example.com';
      const name = 'Scale recipient ' + index;
      const account = await f.prisma.account.create({
        data: {
          email, role: 'STUDENT', status: 'ACTIVE', passwordHash: 'test-only',
          universityStudent: { create: {
            email, fullName: name, majorId: f.admin.student.majorId,
            universityId: 'QS' + randomUUID().slice(0, 8),
          } },
        },
      });
      const registration = await add(account.id);
      expected.set(registration.id, { accountId: account.id, name });
    }
    for (const registrationId of expected.keys()) await f.mark(id, registrationId).expect(200);
    expect((await f.finalize(id)).body).toMatchObject({ presentCount: 50, absentCount: 1 });
    const result = await issue(id);
    expect(result).toMatchObject({ alreadyIssued: false, issuedCount: 50 });
    expect(render).toHaveBeenCalledTimes(50);
    const batch = await verifyBatch(id, [...expected.keys()]);
    for (const row of batch) {
      expect(row.snapshot).toMatchObject({
        recipient: expected.get(row.registrationId), certificateConfiguration: design,
      });
    }
    await f.prisma.account.update({
      where: { id: attendee.accountId },
      data: { universityStudent: { update: { fullName: 'After issuance' } } },
    });
    await f.edit(id, customCertificate('Too late')).expect(409);
    expect(await issue(id)).toEqual({ ...result, alreadyIssued: true });
    expect(render).toHaveBeenCalledTimes(50);
    expect(await f.rows(id)).toEqual(batch);
  });
});
