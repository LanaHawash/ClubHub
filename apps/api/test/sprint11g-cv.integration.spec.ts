import { StudentEventActivityService } from '../src/modules/events/student-event-activity.service';
import { StudentCertificatesService } from '../src/modules/events/student-certificates.service';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import {
  certificateActors,
  openCertificateApp,
  type Actors,
} from './helpers/certificate-workflow';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { StudentCvService } from '../src/modules/student-cv/student-cv.service';
import { StudentCvSourcesService } from '../src/modules/student-cv/student-cv-sources.service';
import {
  createEmptyStudentCvContent as empty,
  type StudentCvSaveRequest,
} from '../src/modules/student-cv/student-cv.types';
import { CertificatePdfService } from '../src/modules/events/certificate-pdf.service';
import {
  consolidateStudentCvEventAchievements,
} from '../src/modules/student-cv/student-cv-achievements';
import {
  categorizeStudentCvAchievements,
} from '../src/modules/student-cv/student-cv-categorization';
jest.setTimeout(60000);
let app: INestApplication,
  p: PrismaService,
  f: Actors,
  cv: StudentCvService,
  sources: StudentCvSourcesService,
  me: string,
  sid: string;
const path = '/students/me/cv';
const body = (
  version = 0,
  summary?: string,
): StudentCvSaveRequest => ({
  version,
  content: {
    ...empty(),
    personalDetails: summary ? { summary } : {},
  },
});
const put = (data: object, token = f.studentToken) =>
  request(app.getHttpServer())
    .put(path)
    .set('Authorization', 'Bearer ' + token)
    .send(data);
const get = () => cv.getSources(me);
const row = () => p.studentCvDraft.findUnique({ where: { studentId: sid } });
const draft = (studentId = sid) => ({
  studentId,
  content: JSON.parse(JSON.stringify(empty())),
});
const emptySources = () => ({
  memberships: [],
  boardAppointments: [],
  eventAttendances: [],
  certificates: [],
});
const sections = [
  'memberships',
  'boardAppointments',
  'eventAttendances',
  'certificates',
] as const;
type Section = (typeof sections)[number];
function choose(
  section: Section,
  sourceId: string,
  version = 0,
) {
  const dto = body(version);

  return {
    ...dto,
    content: {
      ...dto.content,
      verifiedSelections: {
        ...emptySources(),
        [section]: [{ sourceId }],
      },
    },
  };
}
async function earned() {
  const r = await f.fixture();
  const organizer = await r.add(f.admin.account.id, 'CONFIRMED', true);
  for (const id of [r.attendee.id, organizer.id])
    await f.mark(r.id, id).expect(200);
  await f.finalize(r.id);
  await f.issue(r.id).expect(200);
  const batch = await f.rows(r.id);
  return {
    ...r,
    cert: batch.find((x) => x.registrationId === r.attendee.id)!,
    adminCert: batch.find((x) => x.registrationId === organizer.id)!,
  };
}
beforeAll(async () => {
  app = await openCertificateApp();
  p = app.get(PrismaService);
  cv = app.get(StudentCvService);
  sources = app.get(StudentCvSourcesService);
});
beforeEach(async () => {
  await assertConnectedTestDatabase(p);
  f = await certificateActors(app);
  me = f.students[0];
  sid = (await p.account.findUniqueOrThrow({ where: { id: me } }))
    .universityStudentId!;
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('HTTP and account boundaries', () => {
  async function denied(token: string | undefined, status: number) {
    for (const r of [
      request(app.getHttpServer()).get(path),
      request(app.getHttpServer()).get(path + '/sources'),
      request(app.getHttpServer()).put(path).send(body()),
    ]) {
      if (token) r.set('Authorization', 'Bearer ' + token);
      await r.expect(status);
    }
    expect(await row()).toBeNull();
  }
  it.each(['DEANSHIP', 'SUPERVISOR', 'CLUB', 'STUDENT'] as const)(
    'blocks %s without a student profile even with a student claim',
    async (role) => {
      const a = await p.account.create({
        data: {
          email: randomUUID() + '@example.com',
          passwordHash: 'test',
          role,
          status: 'ACTIVE',
        },
      });
      await denied(await f.createAccessToken(a.id, 'STUDENT'), 403);
      await expect(cv.getDraft(a.id)).rejects.toMatchObject({ status: 403 });
    },
  );
  it('rejects missing, invalid, expired, deleted and disabled credentials', async () => {
    await denied(undefined, 401);
    await denied('invalid', 401);
    await denied(
      await new JwtService().signAsync(
        { sub: me, role: 'STUDENT', purpose: 'access' },
        {
          secret: app
            .get(ConfigService)
            .getOrThrow<string>('JWT_ACCESS_SECRET'),
          expiresIn: -60,
        },
      ),
      401,
    );
    const missing = randomUUID();
    await denied(await f.createAccessToken(missing, 'STUDENT'), 401);
    await p.account.update({ where: { id: me }, data: { status: 'DISABLED' } });
    await denied(f.studentToken, 401);
    for (const id of [me, missing])
      await expect(cv.getSources(id)).rejects.toMatchObject({ status: 403 });
  });
  it('derives university identity, empty arrays and private drafts exclusively from the guard', async () => {
    const s = await p.universityStudent.findUniqueOrThrow({
      where: { id: sid },
      include: { major: { include: { faculty: true } } },
    });
    const q =
      '?studentId=' + f.admin.student.id + '&accountId=' + f.admin.account.id;
    expect((await f.own(path + '/sources' + q)).body).toEqual({
     achievements: [],
      identity: {
        fullName: s.fullName,
        universityEmail: s.email,
        majorName: s.major.name,
        facultyName: s.major.faculty.name,
      },
      ...emptySources(),
      warnings: [],
    });
    const initial = {
      exists: false,
      version: 0,
      content: empty(),
      createdAt: null,
      updatedAt: null,
    };
    expect((await f.own(path + q)).body).toEqual(initial);
    await put({ ...body(), studentId: f.admin.student.id }).expect(400);
    await put(body(0, 'private'), f.admin.token)
      .expect(200)
      .expect('Cache-Control', 'private, no-store')
      .expect('Pragma', 'no-cache');
    expect((await f.own(path + q)).body).toEqual(initial);
    expect(
      (await f.own(path, f.admin.token)).body.content.personalDetails.summary,
    ).toBe('private');
    await f.own('/students/me/activity');
    await f.own(f.listPath);
  });
  it('rejects malformed roots and nested overrides before writing', async () => {
    for (const raw of [
      'null',
      'false',
      '2',
      '"str"',
      '[]',
      '{',
      '{}',
      JSON.stringify({ version: 0, content: [] }),
      JSON.stringify({ ...body(), accountId: me }),
      JSON.stringify({
        ...body(),
        content: { ...empty(), personalDetails: { fullName: 'forged' } },
      }),
    ]) {
      await request(app.getHttpServer())
        .put(path)
        .set('Authorization', 'Bearer ' + f.studentToken)
        .type('json')
        .send(raw)
        .expect(400);
    }
    expect(await row()).toBeNull();
  });

    it.each([
    'verifiedSelections',
    'manualSections',
    'memberships',
    'boardAppointments',
    'eventAttendances',
    'certificates',
    'generatedCv',
    'excludedSources',
    'template',
  ])(
    'rejects persistent non-reusable content %s',
    async (field) => {
      const dto = body();

      await put({
        ...dto,
        content: {
          ...dto.content,
          [field]: [],
        },
      }).expect(400);

      expect(await row()).toBeNull();
    },
  );

  it('rejects forged authoritative education information', async () => {
    for (const field of [
      'universityName',
      'majorName',
      'facultyName',
    ]) {
      const dto = body();

      await put({
        ...dto,
        content: {
          ...dto.content,
          education: {
            [field]: 'forged',
          },
        },
      }).expect(400);

      expect(await row()).toBeNull();
    }
  });

  it('prevents prototype keys from persisting or changing ownership', async () => {
    const dto = JSON.parse(
      JSON.stringify(body()).replace(
        '"personalDetails":{}',
        '"personalDetails":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}}}',
      ),
    );
    const res = await put(dto);
    expect([200, 400]).toContain(res.status);
    expect(JSON.stringify(await row())).not.toMatch(
      /polluted|constructor|__proto__/,
    );
    expect({}).not.toHaveProperty('polluted');
  });
  it('enforces default body limit before version or persistence', async () => {
    const dto = body();
    dto.content.projects = Array.from({ length: 50 }, () => ({
      id: randomUUID(),
      title: 'x',
      ongoing: false,
      description: '界'.repeat(2000),
    }));
    await put(dto).expect(413);
    expect(await row()).toBeNull();
  });
  it('rejects an unpaired surrogate with 400 instead of a persistence error', async () => {
    const res = await put(body(0, 'a\ud800b'));
    expect(await row()).toBeNull();
    expect(res.status).toBe(400);
  });
});

describe('membership and leadership', () => {
  it('compares exact activation and expiry instants, local midnight, inclusive end and early termination', async () => {
    const now = new Date('2026-12-23T22:00:00Z'),
      day = 86400000;
    const base = { studentId: sid, clubId: f.primary.id };
    const period = (a: number, b: number) =>
      p.membership.create({
        data: {
          ...base,
          activatedAt: new Date(+now + a * day),
          expiresAt: new Date(+now + b * day),
        },
      });
    const old = await period(-3, -2),
      ending = await period(-2, 0),
      active = await period(0, 1),
      future = await period(1, 2);
    const term = (
      start: string,
      end: string | null,
      endedAt: Date | null = null,
    ) =>
      p.boardAppointment.create({
        data: {
          ...base,
          position: 'Chair',
          startDate: new Date(start),
          endDate: end ? new Date(end) : null,
          endedAt,
        },
      });
    const open = await term('2026-12-24', null),
      last = await term('2026-12-23', '2026-12-24'),
      past = await term('2026-12-20', '2026-12-21'),
      early = await term(
        '2026-11-01',
        '2026-12-28',
        new Date('2026-12-01T22:01Z'),
      ),
      manual = await term('2026-10-01', null, new Date('2026-10-22T21:59Z')),
      next = await term('2026-12-25', null);
    await p.club.update({
      where: { id: base.clubId },
      data: { status: 'ARCHIVED' },
    });
    jest.useFakeTimers({
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'queueMicrotask',
        'performance',
      ],
      now,
    });
    const memberships = await sources.getMemberships(me);
    expect(memberships).toEqual(
      [active, ending, old].map((m) => ({
        sourceId: m.id,
        kind: 'MEMBERSHIP',
        clubName: f.primary.name,
        activatedAt: m.activatedAt.toISOString(),
        expiresAt: m.expiresAt.toISOString(),
        status: m === active ? 'ACTIVE' : 'EXPIRED',
      })),
    );
    const boards = await sources.getBoardAppointments(me);
    expect(boards.map((x) => [x.sourceId, x.ongoing, x.endDate])).toEqual([
      [open.id, true, null],
      [last.id, true, null],
      [past.id, false, '2026-12-21'],
      [early.id, false, '2026-12-02'],
      [manual.id, false, '2026-10-23'],
    ]);
    jest.setSystemTime(+now - 1);
    expect(
      (await sources.getBoardAppointments(me)).some(
        (x) => x.sourceId === open.id,
      ),
    ).toBe(false);
    jest.setSystemTime(now);
    for (const dto of [
      choose('memberships', future.id),
      choose('boardAppointments', next.id),
    ])
          await put(dto).expect(400);
    expect(await row()).toBeNull();
  });
  it('does not substitute paid, pending or canceled applications or qualified nominations for earned records', async () => {
    for (const status of ['PENDING_PAYMENT', 'PAID', 'CANCELED'] as const) {
      const clubId = (
        await p.club.create({
          data: {
            name: randomUUID(),
            classification: 'GENERAL',
            description: 'club',
            contactEmail: randomUUID() + '@example.com',
          },
        })
      ).id;
      const fee = await p.clubMembershipFeeVersion.create({
        data: {
          clubId,
          firstTimeFee: 10,
          renewalFee: 8,
          currency: 'ILS',
          effectiveAt: new Date(),
        },
      });
      const nominatedAt = new Date();
      const deadlineAt = new Date(+nominatedAt + 72 * 3600000);
      await p.membershipApplication.create({
        data: {
          clubId,
          studentId: sid,
          status,
          feeType: 'FIRST_TIME',
          quotedAmount: 10,
          feeVersionId: fee.id,
          paymentDeadlineAt: deadlineAt,
          originalDeadlineAt: deadlineAt,
          paidAt: status === 'PAID' ? new Date() : null,
        },
      });
      const nomination = {
        clubId,
        nominatedAt,
        studentId: sid,
        position: 'Chair',
        proposedStartDate: new Date(),
        proposedEndDate: deadlineAt,
        nominatedById: f.deanId,
        deadlineAt,
        reason: 'NO_MEMBERSHIP' as const,
      };
      await expect(
        p.boardNomination.create({
          data: {
            ...nomination,
            status: 'QUALIFIED',
            qualifiedAt: nominatedAt,
          },
        }),
      ).rejects.toThrow(/s6_nomination_qualification_check/);
      await p.boardNomination.create({ data: nomination });
    }
    expect(await get()).toMatchObject(emptySources());
  });
});

describe('verified attendance and issuance', () => {
    it('categorizes verified event evidence without duplicating certificates', async () => {
    const { cert } = await earned();

    const result = await get();

    const categorized =
      categorizeStudentCvAchievements(result);

    const events = categorized.filter(
      item => item.kind === 'EVENT_ACHIEVEMENT',
    );

    expect(events).toHaveLength(1);

    expect(events[0]).toMatchObject({
      kind: 'EVENT_ACHIEVEMENT',
      evidence: {
        registrationId: cert.registrationId,
        attendanceSourceId: cert.attendanceId,
        participationType: 'ATTENDEE',
        certificate: {
          sourceId: cert.id,
          issuedAt: cert.issuedAt.toISOString(),
        },
      },
    });

    expect(result.warnings).toEqual([]);
  });

  it('prioritizes verified organizer participation during categorization', async () => {
    const { adminCert } = await earned();

    const result =
      await cv.getSources(f.admin.account.id);

    const categorized =
      categorizeStudentCvAchievements(result);

    const events = categorized.filter(
      item => item.kind === 'EVENT_ACHIEVEMENT',
    );

    expect(events).toHaveLength(1);

    expect(events[0]).toMatchObject({
      kind: 'EVENT_ACHIEVEMENT',
      category: 'ORGANIZATIONAL_EXPERIENCE',
      evidence: {
        registrationId: adminCert.registrationId,
        attendanceSourceId: adminCert.attendanceId,
        participationType: 'ORGANIZER',
        certificate: {
          sourceId: adminCert.id,
        },
      },
    });

    expect(result.warnings).toEqual([]);
  });
    it('consolidates verified attendance and certificates by registration identity', async () => {
    const a = await earned();
    const b = await earned();

    const result = await get();

    const achievements =
      consolidateStudentCvEventAchievements(
        result.eventAttendances,
        result.certificates,
      );

    expect(achievements).toHaveLength(2);

    expect(
      achievements.map((item) => item.registrationId).sort(),
    ).toEqual(
      [a.cert.registrationId, b.cert.registrationId].sort(),
    );

    for (const { cert, event } of [a, b]) {
      expect(achievements).toContainEqual({
        registrationId: cert.registrationId,

        eventTitle: event.title,
        eventCategory: event.category,
        eventDescription: event.description,

        clubName: f.primary.name,
        participationType: 'ATTENDEE',

        startDate: event.startDate!.toISOString().slice(0, 10),
        endDate: event.endDate!.toISOString().slice(0, 10),

        attendanceSourceId: cert.attendanceId,

        certificate: {
          sourceId: cert.id,
          issuedAt: cert.issuedAt.toISOString(),
        },
      });
    }

    expect(result.warnings).toEqual([]);
  });
    it('consolidates finalized attendance without requiring certificate issuance', async () => {
    const { id, attendee, event } = await f.fixture();

    await f.mark(id, attendee.id).expect(200);
    await f.finalize(id);

    const result = await get();

    expect(result.certificates).toEqual([]);

    const achievements =
      consolidateStudentCvEventAchievements(
        result.eventAttendances,
        result.certificates,
      );

    expect(achievements).toHaveLength(1);

    expect(achievements[0]).toMatchObject({
      registrationId: attendee.id,
      eventTitle: event.title,
      eventCategory: event.category,
      eventDescription: event.description,
      participationType: 'ATTENDEE',
      certificate: null,
    });

    expect(result.warnings).toEqual([]);
  });
  it('combines four ordered, private categories without rendering or mutating records', async () => {
    const a = await earned(),
      b = await earned();
    const pdf = app.get(CertificatePdfService);
    const render = jest.spyOn(pdf, 'render'),
      probe = jest.spyOn(pdf, 'isDocumentAvailable').mockResolvedValue(false);
    await p.club.update({
      where: { id: f.primary.id },
      data: { status: 'ARCHIVED' },
    });
    await p.eventRegistration.update({
      where: { id: a.attendee.id },
      data: {
        generation: 3,
        participationType: 'ORGANIZER',
        status: 'CANCELLED',
      },
    });
    const before = () =>
      Promise.all([
        p.eventNotification.count(),
        p.studentCvDraft.count(),
        p.membership.findMany({ orderBy: { id: 'asc' } }),
        p.payment.findMany(),
        p.membershipApplication.findMany(),
        p.eventRegistration.findMany({ orderBy: { id: 'asc' } }),
        p.attendance.count(),
        p.certificate.count(),
      ]);
    const snapshot = await before();
    const result = (await f.own(path + '/sources', f.admin.token)).body;
    expect((await f.own(path + '/sources', f.admin.token)).body).toEqual(
      result,
    );
    expect(result.identity.fullName).toBe(f.admin.student.fullName);
    expect(result.memberships).toHaveLength(1);
    expect(result.boardAppointments).toHaveLength(1);
    expect(result.boardAppointments[0].sourceId).toBe(f.admin.appointment.id);
    const mine = await get();
    for (const [data, role, certs] of [
      [result, 'ORGANIZER', [a.adminCert, b.adminCert]],
      [mine, 'ATTENDEE', [a.cert, b.cert]],
    ] as const) {
      expect(data.eventAttendances).toEqual(
        certs
         .map((c) => ({
            sourceId: c.attendanceId,
            registrationId: c.registrationId,
            kind: 'EVENT_ATTENDANCE',
            clubName: f.primary.name,
           eventTitle: a.event.title,
eventCategory: a.event.category,
eventDescription: a.event.description,
participationType: role,
            startDate: a.event.startDate!.toISOString().slice(0, 10),
            endDate: a.event.endDate!.toISOString().slice(0, 10),
          }))
          .sort((x, y) => x.sourceId.localeCompare(y.sourceId)),
      );
      expect(data.certificates).toEqual(
        [...certs]
          .sort((x, y) => +y.issuedAt - +x.issuedAt || y.id.localeCompare(x.id))
         .map((c) => ({
            sourceId: c.id,
            registrationId: c.registrationId,
            kind: 'CERTIFICATE',
            clubName: f.primary.name,
           eventTitle: a.event.title,
            eventCategory: a.event.category,
            participationType: role,
            issuedAt: c.issuedAt.toISOString(),
          })),
            );
      expect(
        data.eventAttendances
          .map((source: { registrationId: string }) => source.registrationId)
          .sort(),
      ).toEqual(
        data.certificates
          .map((source: { registrationId: string }) => source.registrationId)
          .sort(),
      );

      expect(
        new Set(
          data.eventAttendances.map(
            (source: { registrationId: string }) =>
              source.registrationId,
          ),
        ).size,
      ).toBe(data.eventAttendances.length);
    }
    expect(await before()).toEqual(snapshot);
    expect(render).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
    const dto = body();
    dto.content.projects = [
      { id: randomUUID(), title: 'Self-reported', ongoing: false },
    ];
    expect((await put(dto, f.admin.token).expect(200)).body.content).toEqual(
      dto.content,
    );
    for (const k of sections)
      await put(choose(k, result[k][0].sourceId)).expect(400);
    expect(await row()).toBeNull();
  });
  it('excludes absent, pending, paid-only, withdrawn and unfinalized registrations, then retains presence without issuance', async () => {
    const a = await f.fixture();
    await f.finalize(a.id);
    const b = await f.fixture();
    await f.mark(b.id, b.attendee.id).expect(200);
    const mark = await p.attendance.findFirstOrThrow({
      where: { registrationId: b.attendee.id },
    });
    for (const status of ['CANCELLED', 'CONFIRMED', 'EXPIRED'] as const) {
      const r = await f.fixture();
      if (status === 'CONFIRMED')
        await p.payment.create({
          data: {
            eventRegistrationId: r.attendee.id,
            eventRegistrationGeneration: r.attendee.generation,
            method: 'ONLINE',
            provider: 'SIMULATED',
            status: 'CONFIRMED',
            amount: 10,
            confirmedAt: new Date(),
          },
        });
      await p.eventRegistration.update({
        where: { id: r.attendee.id },
        data: {
          status,
          paymentStatus: 'PAID',
          endReason: status === 'CANCELLED' ? 'VOLUNTARY_WITHDRAWAL' : null,
        },
      });
    }
    expect(await get()).toMatchObject(emptySources());
    for (const id of [mark.id, a.attendee.id])
      await put(choose('eventAttendances', id)).expect(400);
    await f.finalize(b.id);
   expect(await get()).toMatchObject({
  eventAttendances: [
    {
      sourceId: mark.id,
      registrationId: mark.registrationId,
    },
  ],
  certificates: [],
});
   await put(
  choose('certificates', mark.id),
).expect(400);

await put(
  choose('eventAttendances', mark.id),
).expect(400);

expect(await row()).toBeNull();

await put(
  body(0, 'Reusable student information'),
).expect(200);
  });
  it.each([
  'generation',
  'eventRevision',
  'participationType',
  'attendanceId',
])(
  'isolates frozen %s mismatch while preserving valid sources and drafts',
  async (field) => {
    const valid = await earned();
    const a = await earned();

    const reusable = body(0, 'Computer engineering student');

await put(reusable).expect(200);

    const prior = await row();

    const snapshot = JSON.parse(
      JSON.stringify(
        (await f.read(a.id)).attendanceFinalizationSnapshot,
      ),
    );

    const who = snapshot.participants.find(
      (v: { registrationId: string }) =>
        v.registrationId === a.attendee.id,
    );

    who[field] =
      field === 'attendanceId'
        ? randomUUID()
        : field === 'participationType'
          ? 'ORGANIZER'
          : who[field] + 1;

    await p.event.update({
      where: { id: a.id },
      data: {
        attendanceFinalizationSnapshot: snapshot,
      },
    });

    const result = (
      await f.get(path + '/sources').expect(200)
    ).body;

    expect(
      result.eventAttendances.map(
        (item: { sourceId: string }) => item.sourceId,
      ),
    ).toEqual([valid.cert.attendanceId]);

    expect(
      result.certificates.map(
        (item: { sourceId: string }) => item.sourceId,
      ),
    ).toEqual([valid.cert.id]);

    expect(result.warnings).toEqual([
      expect.objectContaining({
        kind: 'CERTIFICATE',
        code: 'SOURCE_EVIDENCE_INVALID',
      }),
      expect.objectContaining({
        kind: 'EVENT_ATTENDANCE',
        code: 'SOURCE_EVIDENCE_INVALID',
      }),
    ]);

    await f.get('/students/me/activity').expect(409);

       expect(await row()).toEqual(prior);

    expect(
      (await f.own(path)).body.content,
    ).toEqual(reusable.content);

    await put(
      choose('eventAttendances', a.cert.attendanceId, 1),
    ).expect(400);

    await put(
      choose('certificates', a.cert.id, 1),
    ).expect(400);

    await put(
      choose('eventAttendances', valid.cert.attendanceId, 1),
    ).expect(400);

    expect(await row()).toEqual(prior);

    const updated = body(1, 'Updated student information');

    await put(updated).expect(200);

    expect((await row())?.version).toBe(2);

    expect(
      (await f.own(path)).body.content,
    ).toEqual(updated.content);
  },
);
 it.each([
  'recipient.accountId',
  'recipient.studentId',
  'participation.registrationId',
  'participation.generation',
  'attendance.id',
  'participation.type',
  'event.revision',
  'attendance.markedAt',
])(
  'isolates inconsistent issued %s without hiding valid attendance',
  async (field) => {
    const valid = await earned();
    const { cert } = await earned();

    const snapshot = JSON.parse(
      JSON.stringify(cert.snapshot),
    );

    const [section, key] = field.split('.');

    snapshot[section][key] =
      key === 'type'
        ? 'ORGANIZER'
        : typeof snapshot[section][key] === 'number'
          ? 99
          : randomUUID();

    await p.certificate.update({
      where: { id: cert.id },
      data: { snapshot },
    });

    // Existing activity endpoint remains strict.
    await f.get('/students/me/activity').expect(409);

    const result = await get();

    expect(
      result.certificates.map(
        item => item.sourceId,
      ),
    ).toEqual([valid.cert.id]);

    expect(
      result.eventAttendances.map(
        item => item.sourceId,
      ),
    ).toEqual(
      [
        cert.attendanceId,
        valid.cert.attendanceId,
      ].sort(),
    );

    expect(result.warnings).toEqual([
      expect.objectContaining({
        kind: 'CERTIFICATE',
        code: 'SOURCE_EVIDENCE_INVALID',
      }),
    ]);

        await put(
      choose('certificates', cert.id),
    ).expect(400);

    await put(
      choose('eventAttendances', cert.attendanceId),
    ).expect(400);

    expect(await row()).toBeNull();

    const reusable = body(0, 'Reusable student information');

    await put(reusable).expect(200);

    expect((await row())?.version).toBe(1);

    expect(
      (await f.own(path)).body.content,
    ).toEqual(reusable.content);
  },
);
  it('keeps issuance title independent of subsequent live edits and unavailable template', async () => {
    const { cert, id, event } = await earned();
    const snapshot = JSON.parse(JSON.stringify(cert.snapshot));
    snapshot.templateVersion = 'missing-template';
    await p.certificate.update({
      where: { id: cert.id },
      data: { snapshot, templateVersion: snapshot.templateVersion },
    });
    await p.event.update({
      where: { id },
      data: {
        title: 'New title',
        startDate: new Date('2030-01-01'),
        endDate: new Date('2030-01-02'),
      },
    });
    expect((await get()).certificates).toMatchObject([
      { sourceId: cert.id, eventTitle: event.title },
    ]);
  });
  it('recovers earned title and dates when only a certificate proves the older revision', async () => {
    const { id, event, cert } = await earned();
    await p.event.update({
      where: { id },
      data: {
        revision: event.revision + 1,
        title: 'Changed',
        description: 'New description that must not appear in historical evidence',
        startDate: new Date('2030-01-01'),
        endDate: new Date('2030-01-02'),
      },
    });
    expect(await sources.getCertificates(me)).toMatchObject([
      { sourceId: cert.id, eventTitle: event.title },
    ]);
    expect((await get()).eventAttendances).toMatchObject([
      {
        sourceId: cert.attendanceId,
        eventTitle: event.title,
        eventCategory: event.category,
        eventDescription: null,
        startDate: event.startDate!.toISOString().slice(0, 10),
      },
    ]);
  });
  it('uses the applied historical revision for finalized presence without issuance', async () => {
    const { id, attendee, event } = await f.fixture();
    await f.mark(id, attendee.id).expect(200);
    await f.finalize(id);
    const snapshot = {
      eventId: id,
      revision: 2,
      title: event.title,
      description: 'Original verified workshop description',
      category: event.category,
      startsAt: event.startsAt!.toISOString(),
      endsAt: event.endsAt!.toISOString(),
      startDate: event.startDate!.toISOString().slice(0, 10),
      endDate: event.endDate!.toISOString().slice(0, 10),
    };
    for (const revision of [2, 3]) {
      await p.eventRevision.create({
        data: {
          eventId: id,
          baseRevision: revision - 1,
          proposedRevision: revision,
          round: 1,
          createdById: f.admin.account.id,
          state: 'APPLIED',
          snapshot:
            revision === 2 ? snapshot : { ...snapshot, revision, title: 'New' },
        },
      });
    }
    await p.event.update({
      where: { id },
      data: {
        revision: 3,
        title: 'New',
        description: 'Updated description',
      },
    });
    expect((await get()).eventAttendances).toMatchObject([
      {
        eventTitle: event.title,
        eventCategory: event.category,
        eventDescription: snapshot.description,
        startDate: snapshot.startDate,
        endDate: snapshot.endDate,
      },
    ]);
  });
    it('preserves verified historical descriptions alongside certificate evidence', async () => {
    const { id, event, cert } = await earned();

    const historicalDescription =
      'Original verified technical workshop description';

    const snapshot = {
      eventId: id,
      revision: event.revision,
      title: event.title,
      category: event.category,
      description: historicalDescription,
      startsAt: event.startsAt!.toISOString(),
      endsAt: event.endsAt!.toISOString(),
      startDate: event.startDate!.toISOString().slice(0, 10),
      endDate: event.endDate!.toISOString().slice(0, 10),
    };

    await p.eventRevision.create({
      data: {
        eventId: id,
        baseRevision: event.revision - 1,
        proposedRevision: event.revision,
        round: 1,
        createdById: f.admin.account.id,
        state: 'APPLIED',
        snapshot,
      },
    });

    await p.eventRevision.create({
      data: {
        eventId: id,
        baseRevision: event.revision,
        proposedRevision: event.revision + 1,
        round: 1,
        createdById: f.admin.account.id,
        state: 'APPLIED',
        snapshot: {
          ...snapshot,
          revision: event.revision + 1,
          title: 'Updated event',
          description: 'Updated event description',
        },
      },
    });

    await p.event.update({
      where: { id },
      data: {
        revision: event.revision + 1,
        title: 'Updated event',
        description: 'Updated event description',
      },
    });

    const result = await get();

    expect(result.eventAttendances).toMatchObject([
      {
        sourceId: cert.attendanceId,
        registrationId: cert.registrationId,
        eventTitle: event.title,
        eventCategory: event.category,
        eventDescription: historicalDescription,
      },
    ]);

    expect(result.certificates).toMatchObject([
      {
        sourceId: cert.id,
        registrationId: cert.registrationId,
        eventTitle: event.title,
        eventCategory: event.category,
      },
    ]);

    expect(result.warnings).toEqual([]);
  });
  it('retains legacy issuance and rejects a missing participant as a source', async () => {
    const { cert, id } = await earned();
    const snapshot = JSON.parse(JSON.stringify(cert.snapshot));
    delete snapshot.certificateConfiguration;
    snapshot.version = 1;
    snapshot.templateVersion = 'clubhub-certificate-v1';
    await p.certificate.update({
      where: { id: cert.id },
      data: { snapshot, templateVersion: snapshot.templateVersion },
    });
    expect((await get()).certificates).toMatchObject([{ sourceId: cert.id }]);
    const frozen = JSON.parse(
      JSON.stringify((await f.read(id)).attendanceFinalizationSnapshot),
    );
    const participant = frozen.participants.find(
      (item: { attendanceId: string }) =>
        item.attendanceId === cert.attendanceId,
    );
    participant.registrationId = randomUUID();
    await p.event.update({
      where: { id },
      data: { attendanceFinalizationSnapshot: frozen },
    });
   expect(
  await sources.getEventAttendances(me),
).toEqual([]);

const result = await get();

expect(result.eventAttendances).toEqual([]);
expect(result.certificates).toEqual([]);

expect(result.warnings).toContainEqual(
  expect.objectContaining({
    kind: 'CERTIFICATE',
    code: 'SOURCE_EVIDENCE_INVALID',
  }),
);

await put(
  choose('eventAttendances', cert.attendanceId),
).expect(400);

await put(
  choose('certificates', cert.id),
).expect(400);

expect(await row()).toBeNull();

await put(body()).expect(200);
  });
 it(
  'never fabricates an unrecoverable older event from the live title',
  async () => {
    const valid = await earned();

    const a = await f.fixture();

    await f.mark(
      a.id,
      a.attendee.id,
    ).expect(200);

    await f.finalize(a.id);

    const attendance =
      await p.attendance.findFirstOrThrow({
        where: {
          registrationId: a.attendee.id,
        },
      });

    await p.event.update({
      where: { id: a.id },
      data: {
        revision: 3,
        title: 'Changed',
      },
    });

    const result = (
      await f.get(path + '/sources').expect(200)
    ).body;

    expect(result.eventAttendances).toEqual([
      expect.objectContaining({
        sourceId: valid.cert.attendanceId,
      }),
    ]);

    expect(result.warnings).toContainEqual(
      expect.objectContaining({
        kind: 'EVENT_ATTENDANCE',
        code: 'SOURCE_EVIDENCE_INVALID',
      }),
    );

    await f.get('/students/me/activity').expect(409);

    await put(
      choose('eventAttendances', attendance.id),
    ).expect(400);

    expect(await row()).toBeNull();

    await put(body()).expect(200);
  },
);


it.each([
  'attendance',
  'certificate',
] as const)(
 'propagates unexpected %s source failures without blocking reusable information saves',
  async (kind) => {
    const failure = new Error(
      'Unexpected evidence service failure',
    );

    if (kind === 'attendance') {
      jest.spyOn(
        app.get(StudentEventActivityService),
        'getOwnVerifiedAttendanceSources',
      ).mockRejectedValue(failure);
    } else {
      jest.spyOn(
        app.get(StudentCertificatesService),
        'getOwnVerifiedCertificateSources',
      ).mockRejectedValue(failure);
    }

        await expect(get()).rejects.toBe(failure);

    expect(await row()).toBeNull();

    const reusable = body(0, 'Reusable student information');

    const saved = await cv.saveDraft(me, reusable);

    expect(saved.exists).toBe(true);
    expect(saved.version).toBe(1);
    expect(saved.content).toEqual(reusable.content);

    expect((await row())?.content).toEqual(reusable.content);

    await expect(get()).rejects.toBe(failure);
  },
);
});

describe('reusable information integrity', () => {
    it('round trips reusable information across service recreation, clears and enforces versions', async () => {
    const dto = body(0, 'مرحبا 🌍\nHello');

    dto.content.personalDetails.contactEmail =
      'student@example.org';

    dto.content.education = {
      gpa: 3.5,
      gpaScale: 4,
      graduationDate: '2027-06-30',
      graduationStatus: 'EXPECTED',
    };

    dto.content.projects.push({
      id: randomUUID(),
      title: 'مشروع',
      ongoing: true,
      startDate: '2026-09-01',
      description: 'University software project',
      projectUrl: 'https://example.org/project',
    });

    dto.content.skills = [
      'TypeScript',
      'Teamwork',
    ];

    dto.content.languages = [
      {
        name: 'Arabic',
        proficiency: 'Native',
      },
      {
        name: 'English',
      },
    ];

    const a = (await put(dto).expect(200)).body;

    expect(a).toMatchObject({
      version: 1,
      exists: true,
      content: dto.content,
    });

    expect((await row())?.content).toEqual(dto.content);

    expect(
      await new StudentCvService(p, sources).getDraft(me),
    ).toEqual(a);

    expect(
      await p.studentCvDraft.count({
        where: { studentId: sid },
      }),
    ).toBe(1);

    for (const version of [0, 2]) {
      expect(
        (await put(body(version)).expect(409)).body.code,
      ).toBe('STUDENT_CV_VERSION_CONFLICT');
    }

    expect((await f.own(path)).body).toEqual(a);

    const b = (await put(body(1)).expect(200)).body;

    expect(b).toMatchObject({
      content: empty(),
      version: 2,
      createdAt: a.createdAt,
    });

    expect(
      Date.parse(b.updatedAt),
    ).toBeGreaterThan(
      Date.parse(a.updatedAt),
    );

    expect(
      (await put(body(2)).expect(200)).body.version,
    ).toBe(3);
  });
  it('stops before signed integer overflow', async () => {
    await p.studentCvDraft.create({
      data: { ...draft(), version: 2147483646 },
    });
    expect((await put(body(2147483646)).expect(200)).body.version).toBe(
      2147483647,
    );
    const prior = await row();
    expect((await put(body(2147483647)).expect(409)).body.code).toBe(
      'STUDENT_CV_VERSION_LIMIT',
    );
    expect(await row()).toEqual(prior);
  });
  it.each(['scalar', 'schema', 'nested', 'unknown', 'constructor'])(
    'rejects %s corruption without leaking stored fields',
    async (mode) => {
      const content =
        mode === 'scalar'
          ? 'secret'
          : mode === 'schema'
            ? { ...empty(), schemaVersion: 1 }
            : {
                ...empty(),
                personalDetails:
                  mode === 'nested' ? { phone: 123 } : { [mode]: 'secret' },
              };
      await p.studentCvDraft.create({
        data: { ...draft(), content: JSON.parse(JSON.stringify(content)) },
      });
      const r = await f.get(path);
      expect(JSON.stringify(r.body)).not.toContain('secret');
      expect(r.status).toBe(500);
    },
  );
  it('database rejects duplicate and orphan drafts, cascades key change and deletion', async () => {
    const student = await p.universityStudent.create({
      data: {
        universityId: randomUUID().slice(0, 10),
        email: randomUUID() + '@example.org',
        fullName: 'Temp',
        majorId: f.admin.student.majorId,
      },
    });
    const data = draft(student.id),
      created = await p.studentCvDraft.create({ data });
    expect(created.version).toBe(1);
    await expect(p.studentCvDraft.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
    await expect(
      p.studentCvDraft.create({ data: draft(randomUUID()) }),
    ).rejects.toMatchObject({ code: 'P2003' });
    const id = randomUUID();
    await p.universityStudent.update({
      where: { id: student.id },
      data: { id },
    });
    const where = { id: created.id };
    expect(
      (await p.studentCvDraft.findUniqueOrThrow({ where })).studentId,
    ).toBe(id);
    await p.universityStudent.delete({ where: { id } });
    expect(await p.studentCvDraft.findUnique({ where })).toBeNull();
  });
   it.each(sections)(
    'rejects persistent %s selections regardless of source ownership',
    async (k) => {
      await earned();

      const admin = f.admin.account.id;
      const all = await cv.getSources(admin);
      const id = all[k][0].sourceId;

      await put(
        body(0, 'Private reusable information'),
        f.admin.token,
      ).expect(200);

      const prior = await cv.getDraft(admin);

      for (const invalid of [
        id,
        randomUUID(),
        all[sections.find((s) => s !== k)!][0].sourceId,
      ]) {
        await put(
          choose(k, invalid, 1),
          f.admin.token,
        ).expect(400);

        expect(
          await cv.getDraft(admin),
        ).toEqual(prior);
      }

      const dup = choose(k, id, 1);

      const duplicateRequest = {
        ...dup,
        content: {
          ...dup.content,
          verifiedSelections: {
            ...emptySources(),
            [k]: [
              { sourceId: id },
              { sourceId: id.toUpperCase() },
            ],
          },
        },
      };

      await put(
        duplicateRequest,
        f.admin.token,
      ).expect(400);

      await put(
        choose(k, id),
      ).expect(400);

      expect(
        await cv.getDraft(admin),
      ).toEqual(prior);

      expect(await row()).toBeNull();
    },
  );
   it('retrieves fresh evidence without modifying reusable information', async () => {
    const { cert } = await earned();

    const dto = body(0, 'Reusable student information');

    const saved = (await put(dto).expect(200)).body;

    const prior = await row();

    expect(
      (await get()).certificates,
    ).toContainEqual(
      expect.objectContaining({
        sourceId: cert.id,
      }),
    );

    await p.certificate.delete({
      where: { id: cert.id },
    });

    const latest = await get();

    expect(
      latest.certificates.map(
        (item) => item.sourceId,
      ),
    ).not.toContain(cert.id);

    expect(
      (await f.own(path)).body,
    ).toEqual(saved);

    expect(await row()).toEqual(prior);

    await put(
      choose('certificates', cert.id, 1),
    ).expect(400);

    expect(await row()).toEqual(prior);

    const updated = body(
      1,
      'Updated reusable information',
    );

    const response = (
      await put(updated).expect(200)
    ).body;

    expect(response.version).toBe(2);
    expect(response.content).toEqual(updated.content);

    expect((await row())?.content).toEqual(
      updated.content,
    );
  });
});

describe('controlled interleavings', () => {
 it('does not combine pre-change identity with post-change membership from one atomic change', async () => {
  const original =
    await sources.getUniversityIdentity(me);

  let intercepted = false;

  const scoped = p.$extends({
    query: {
      membership: {
        async findMany({ args, query }) {
          if (!intercepted) {
            intercepted = true;

            await p.$transaction([
              p.universityStudent.update({
                where: { id: sid },
                data: {
                  fullName: 'Changed',
                },
              }),

              p.membership.create({
                data: {
                  studentId: sid,
                  clubId: f.primary.id,

                  activatedAt: new Date(
                    Date.now() - 60000,
                  ),

                  expiresAt: new Date(
                    Date.now() + 60000,
                  ),
                },
              }),
            ]);
          }

          return query(args);
        },
      },
    },
  });

  const service = new StudentCvSourcesService(
    scoped as unknown as PrismaService,
    app.get(StudentEventActivityService),
    app.get(StudentCertificatesService),
  );

  const result = await service.getSources(me);

  // Ensure the concurrent change actually occurred.
  expect(intercepted).toBe(true);

  // The transaction began before the concurrent change.
  expect([
    result.identity.fullName,
    result.memberships.length,
  ]).toEqual([
    original.fullName,
    0,
  ]);

  // A subsequent request must observe the committed change.
  const latest = await sources.getSources(me);

  expect([
    latest.identity.fullName,
    latest.memberships.length,
  ]).toEqual([
    'Changed',
    1,
  ]);
});
  it.each([0, 1])(
    'only one HTTP save wins from version %i',
    async (version) => {
      if (version) await put(body()).expect(200);
      const pair = await Promise.all(
        ['one', 'two'].map((text) => put(body(version, text))),
      );
      expect(pair.map((x) => x.status).sort()).toEqual([200, 409]);
      expect(pair.find((x) => x.status === 409)!.body.code).toBe(
        'STUDENT_CV_VERSION_CONFLICT',
      );
      const winner = pair.find((x) => x.status === 200)!.body;
      expect(winner.version).toBe(version + 1);
      expect(await cv.getDraft(me)).toEqual(winner);
      expect(await p.studentCvDraft.count({ where: { studentId: sid } })).toBe(
        1,
      );
    },
  );
  it('allows independent concurrent creators', async () => {
    await Promise.all([
      put(body(0, 'one')).expect(200),
      put(body(0, 'two'), f.admin.token).expect(200),
    ]);
    expect((await cv.getDraft(me)).content.personalDetails.summary).toBe('one');
    expect(
      (await cv.getDraft(f.admin.account.id)).content.personalDetails.summary,
    ).toBe('two');
  });
  it('rolls back when the post-update lookup throws inside the transaction', async () => {
    await put(body()).expect(200);
    const prior = await row();
    const db = p.$extends({
      query: {
        studentCvDraft: {
          async findUniqueOrThrow() {
            throw Error('lookup failed');
          },
        },
      },
    });
    await expect(
      new StudentCvService(db as unknown as PrismaService, sources).saveDraft(
        me,
        body(1, 'lost'),
      ),
    ).rejects.toThrow('lookup failed');
    expect(await row()).toEqual(prior);
  });
  it.each([0, 1])(
    'does not commit version %i if response validation fails',
    async (version) => {
      if (version) await put(body()).expect(200);
      const prior = await row();
      // Fault injection after valid input, independent of the HTTP pipe.
      const fault = jest
        .spyOn(
          cv as unknown as {
            validateStoredContent(c: unknown): Promise<unknown>;
          },
          'validateStoredContent',
        )
        .mockRejectedValueOnce(Error('validation failed'));
      await expect(cv.saveDraft(me, body(version, 'lost'))).rejects.toThrow(
        'validation failed',
      );
      fault.mockRestore();
      expect(await row()).toEqual(prior);
    },
  );

    it.each([0, 1])(
    'does not retrieve extracurricular sources when saving reusable information from version %i',
    async (version) => {
      if (version) {
        await put(body()).expect(200);
      }

      const hook = jest
        .spyOn(sources, 'getSources')
        .mockRejectedValue(
          new Error('Unexpected source retrieval'),
        );

      const dto = body(
        version,
        'Independent reusable information',
      );

      const response = (
        await put(dto).expect(200)
      ).body;

      expect(hook).not.toHaveBeenCalled();

      expect(response.version).toBe(version + 1);
      expect(response.content).toEqual(dto.content);

      expect((await row())?.content).toEqual(
        dto.content,
      );

      expect(await cv.getDraft(me)).toEqual(response);

      expect(hook).not.toHaveBeenCalled();
    },
  );
});
