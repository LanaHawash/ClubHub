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
import { StudentCvService } from '../src/modules/student-cv/student-cv.service';
import { StudentCvSourcesService } from '../src/modules/student-cv/student-cv-sources.service';
import {
  createEmptyStudentCvContent as empty,
} from '../src/modules/student-cv/student-cv.types';

jest.setTimeout(30000);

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

function input() {
  return {
    content: empty(),
    version: 0,
  };
}

type Input = ReturnType<typeof input>;

const row = (studentId = sid) =>
  p.studentCvDraft.findUnique({
    where: { studentId },
  });

async function present(issue = false) {
  const r = await f.fixture();

  await f.mark(r.id, r.attendee.id).expect(200);
  await f.finalize(r.id);

  if (issue) {
    await f.issue(r.id).expect(200);
  }

  const mark = await p.attendance.findFirstOrThrow({
    where: {
      registrationId: r.attendee.id,
    },
  });

  return { ...r, mark };
}///
describe('reusable information authorization', () => {
  const accountChanges = {
    disabled: { status: 'DISABLED' },
    changedRole: { role: 'SUPERVISOR' },
    unlinked: { universityStudentId: null },
  } as const;

  for (const [label, data] of Object.entries(accountChanges)) {
    it(`rejects a ${label} account before saving`, async () => {
      await p.account.update({
        where: { id: me },
        data,
      });

      await expect(
        cv.saveDraft(me, input()),
      ).rejects.toMatchObject({
        status: 403,
      });

      expect(await row()).toBeNull();
    });

    it(`preserves existing information for a ${label} account`, async () => {
      await cv.saveDraft(me, input());

      const original = await row();

      await p.account.update({
        where: { id: me },
        data,
      });

      const dto = input();
      dto.version = 1;
      dto.content.personalDetails.summary = 'Changed';

      await expect(
        cv.saveDraft(me, dto),
      ).rejects.toMatchObject({
        status: 403,
      });

      expect(await row()).toEqual(original);
    });
  }
});

describe('independent extracurricular evidence', () => {
  it('invalid certificate evidence does not suppress valid attendance', async () => {
    const r = await present(true);

    await p.certificate.update({
      where: {
        registrationId: r.attendee.id,
      },
      data: {
        snapshot: {},
      },
    });

    const result = await cv.getSources(me);

    expect(result.certificates).toHaveLength(0);

    expect(result.eventAttendances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceId: r.mark.id,
        }),
      ]),
    );
  });

  it('saving reusable information does not retrieve extracurricular evidence', async () => {
    const getSources = jest.spyOn(
      sources,
      'getSources',
    );

    const dto = input();

    dto.content.personalDetails.summary =
      'Software engineering student';

    await expect(
      cv.saveDraft(me, dto),
    ).resolves.toMatchObject({
      version: 1,
    });

    expect(getSources).not.toHaveBeenCalled();

    expect(await row()).toMatchObject({
      version: 1,
      content: dto.content,
    });
  });

  it('newly finalized attendance is available on subsequent retrieval', async () => {
    const initial = await cv.getSources(me);

    const r = await present();

    expect(
      initial.eventAttendances.some(
        item => item.sourceId === r.mark.id,
      ),
    ).toBe(false);

    const updated = await cv.getSources(me);

    expect(updated.eventAttendances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceId: r.mark.id,
        }),
      ]),
    );
  });
});
function prismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('injected ' + code, {
    code,
    clientVersion: Prisma.prismaVersion.client,
    meta,
  });
}
describe('reusable information atomicity', () => {
  for (const version of [0, 1]) {
    it(
      `rolls back a failed save at version ${version}`,
      async () => {
        if (version) {
          await cv.saveDraft(me, input());
        }

        const dto = input();

        dto.version = version;
        dto.content.personalDetails.summary =
          'Updated information';

        const original = await row();

        const fault = Error('response failed');

        jest
          .spyOn(
            cv as unknown as {
              validateStoredContent(
                x: unknown,
              ): Promise<unknown>;
            },
            'validateStoredContent',
          )
          .mockRejectedValueOnce(fault);

        await expect(
          cv.saveDraft(me, dto),
        ).rejects.toBe(fault);

        expect(await row()).toEqual(original);

        await cv.saveDraft(me, dto);

        expect(await row()).toMatchObject({
          version: version + 1,
          content: dto.content,
        });
      },
    );
  }

  it.each(['P2034', 'P2025'])(
    'propagates %s without CV-specific transaction retries',
    async code => {
      let calls = 0;

      const failure = prismaError(code);

      const db = p.$extends({
        query: {
          studentCvDraft: {
            async create({ query, args }) {
              calls++;

              await query(args);

              throw failure;
            },
          },
        },
      });

      const service = new StudentCvService(
        db as unknown as PrismaService,
        sources,
      );

      await expect(
        service.saveDraft(me, input()),
      ).rejects.toBe(failure);

      expect(calls).toBe(1);
      expect(await row()).toBeNull();
    },
  );
});
describe('concurrent reusable information saves', () => {
  async function pair(
    left: Input,
    right: Input,
    other = me,
  ) {
    let arrivals = 0;

    let release!: () => void;

    const barrier = new Promise<void>(resolve => {
      release = resolve;
    });

    const db = p.$extends({
      query: {
        studentCvDraft: {
          async findUnique({ query, args }) {
            const result = await query(args);

            if (
              args.select?.version === true &&
              arrivals < 2
            ) {
              arrivals++;

              if (arrivals === 2) {
                release();
              }

              let timer:
                | ReturnType<typeof setTimeout>
                | undefined;

              try {
                await Promise.race([
                  barrier,

                  new Promise<never>((_, reject) => {
                    timer = setTimeout(
                      () =>
                        reject(
                          Error(
                            'Both version reads must overlap',
                          ),
                        ),
                      3000,
                    );
                  }),
                ]);
              } finally {
                clearTimeout(timer);
              }
            }

            return result;
          },
        },
      },
    });

    const service = new StudentCvService(
      db as unknown as PrismaService,
      sources,
    );

    left.content.personalDetails.summary = 'left';
    right.content.personalDetails.summary = 'right';

    const results = await Promise.allSettled([
      service.saveDraft(me, left),
      service.saveDraft(other, right),
    ]);

    expect(arrivals).toBe(2);

    if (other === me) {
      const success = results.filter(
        result => result.status === 'fulfilled',
      );

      expect(success).toHaveLength(1);

      expect(
        results.find(
          result => result.status === 'rejected',
        )?.reason,
      ).toMatchObject({
        status: 409,
        response: {
          code: 'STUDENT_CV_VERSION_CONFLICT',
        },
      });

      const winner =
        results[0].status === 'fulfilled'
          ? left
          : right;

      const persisted = await row();

      expect(persisted?.version).toBe(
        winner.version + 1,
      );

      expect(persisted?.content).toStrictEqual(
        winner.content,
      );

      expect(await cv.getDraft(me)).toStrictEqual(
        success[0].value,
      );

      return;
    }

    for (const [index, accountId] of [
      me,
      other,
    ].entries()) {
      expect(results[index].status).toBe(
        'fulfilled',
      );

      const studentId =
        await sources.getStudentId(accountId);

      expect(await row(studentId)).toMatchObject({
        version: 1,
        content:
          index === 0
            ? left.content
            : right.content,
      });
    }
  }

  it('only one concurrent first save succeeds', async () => {
    await pair(input(), input());
  });

  it('only one concurrent versioned update succeeds', async () => {
    await cv.saveDraft(me, input());

    await pair(
      { ...input(), version: 1 },
      { ...input(), version: 1 },
    );
  });

  it('independent students can save concurrently', async () => {
    await pair(
      input(),
      input(),
      f.students[1],
    );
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
