import * as lock from '../src/shared/events/event-lock';
import { INestApplication, ValidationPipe } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';

import request from 'supertest';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../src/app.module';

import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';

import { PrismaService } from '../src/shared/prisma/prisma.service';

import { getLocalBoardDate } from '../src/shared/membership/board-term';

import { trackTestDatabaseResource } from './helpers/test-database-resource';

import {
  Prisma,
  EventRegistrationStatus,
} from '../src/generated/prisma/client';
import { ClubsService } from '../src/modules/clubs/clubs.service';
describe('Student certificate retrieval', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let studentToken: string;
  let deanshipToken: string;

  const unknownId = randomUUID();

  async function createEffectiveAdmin(clubId: string, deanshipId: string) {
    const suffix = randomUUID().slice(0, 8);
    const now = Date.now();
    const day = 86_400_000;

    const faculty = await prisma.faculty.create({
      data: {
        name: `S10 Admin Faculty ${suffix}`,
      },
    });

    const major = await prisma.major.create({
      data: {
        name: `S10 Admin Major ${suffix}`,
        facultyId: faculty.id,
      },
    });

    const email = `s10-admin-${suffix}@example.com`;

    const student = await prisma.universityStudent.create({
      data: {
        email,
        universityId: `S10A${suffix}`,
        fullName: 'Sprint 10 Test Administrator',
        majorId: major.id,
      },
    });

    const account = await prisma.account.create({
      data: {
        email,
        role: 'STUDENT',
        status: 'ACTIVE',
        passwordHash: 'integration-test-only',
        universityStudentId: student.id,
      },
    });

    await prisma.membership.create({
      data: {
        clubId,
        studentId: student.id,
        activatedAt: new Date(now - 30 * day),
        expiresAt: new Date(now + 300 * day),
      },
    });

    const appointment = await prisma.boardAppointment.create({
      data: {
        clubId,
        studentId: student.id,
        position: 'Board Member',

        startDate: getLocalBoardDate(new Date(now - day)),

        endDate: getLocalBoardDate(new Date(now + 90 * day)),
      },
    });

    const adminService = app.get(ClubAdminAssignmentsService);

    await adminService.assignAdmin(
      clubId,
      {
        boardAppointmentId: appointment.id,
        position: 'SECOND_ADMIN',
      },
      deanshipId,
    );

    const token = await createAccessToken(account.id, 'STUDENT');

    return {
      account,
      student,
      appointment,
      token,
    };
  }

  async function createAccessToken(
    accountId: string,
    role: string,
  ): Promise<string> {
    const config = app.get(ConfigService);
    const jwt = new JwtService();

    return jwt.signAsync(
      {
        sub: accountId,
        role,
        purpose: 'access',
      },
      {
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: '30m',
      },
    );
  }

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required.');
    }

    const target = new URL(databaseUrl);

    if (
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.port !== '5433' ||
      target.pathname !== '/clubhub_test'
    ) {
      throw new Error(
        'Attendance integration tests require the isolated clubhub_test database.',
      );
    }

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = trackTestDatabaseResource(
      moduleRef.createNestApplication(),
      (application) => application.close(),
    );

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = app.get(PrismaService);

    const dean = await staff('DEANSHIP');
    deanId = dean.id;
    deanshipToken = await createAccessToken(dean.id, dean.role);
    const supervisor = await staff('SUPERVISOR');
    supervisorToken = await createAccessToken(supervisor.id, supervisor.role);
    primary = await club();
    partner = await club();
    admin = await createEffectiveAdmin(primary.id, deanId);
    collaborator = await createEffectiveAdmin(partner.id, deanId);
    outsider = await createEffectiveAdmin((await club()).id, deanId);
    for (let i = 0; i < 2; i++) {
      const email = randomUUID() + '@example.com';
      const row = await prisma.account.create({
        data: {
          role: 'STUDENT',
          email,
          status: 'ACTIVE',
          passwordHash: 'test-only',
          universityStudent: {
            create: {
              email,
              universityId: 'QB' + randomUUID().slice(0, 8),
              fullName: 'Recipient ' + i,
              majorId: admin.student.majorId,
            },
          },
        },
      });
      students.push(row.id);
    }
    studentToken = await createAccessToken(students[0], 'STUDENT');
  });

  const staff = (role: 'SUPERVISOR' | 'DEANSHIP' | 'CLUB') =>
    prisma.account.create({
      data: {
        role,
        email: randomUUID() + '@example.com',
        status: 'ACTIVE',
        passwordHash: 'test-only',
      },
    });
  const club = () =>
    prisma.club.create({
      data: {
        name: 'Batch ' + randomUUID(),
        classification: 'GENERAL',
        description: 'QA club',
        contactEmail: randomUUID() + '@example.com',
      },
    });
  const students: string[] = [];
  type Admin = Awaited<ReturnType<typeof createEffectiveAdmin>>;
  let admin: Admin, collaborator: Admin, outsider: Admin;
  let primary: Awaited<ReturnType<typeof club>>, partner: typeof primary;
  let deanId: string, supervisorToken: string;

  const post = (id: string, path: string, token = admin.token) =>
    request(app.getHttpServer())
      .post('/events/' + id + '/' + path)
      .set('Authorization', 'Bearer ' + token);
  const issue = (id: string, token = admin.token) =>
    post(id, 'certificates', token);
  const mark = (id: string, registrationId: string, present = true) =>
    post(id, 'attendance/manual').send({ registrationId, present });
  const finalize = (id: string) => post(id, 'attendance/finalize').expect(200);
  const read = (id: string) =>
    prisma.event.findUniqueOrThrow({ where: { id } });
  const rows = (eventId: string) =>
    prisma.certificate.findMany({
      where: { registration: { eventId } },
      orderBy: { id: 'asc' },
    });
  async function empty(id: string) {
    expect(await rows(id)).toHaveLength(0);
    expect(await read(id)).toMatchObject({
      certificatesIssuedAt: null,
      certificatesIssuedByAccountId: null,
    });
  }
  async function fixture(clubId = primary.id) {
    const now = Date.now(),
      startsAt = new Date(now - 7200000),
      endsAt = new Date(now - 3600000);
    const event = await prisma.event.create({
      data: {
        clubId,
        createdByAccountId: deanId,
        status: 'PUBLISHED',
        publishedAt: new Date(now - 86400000),
        approvalRound: 1,
        title: 'Certificate QA',
        description: 'Integration',
        category: 'WORKSHOP',
        startsAt,
        endsAt,
        startDate: getLocalBoardDate(startsAt),
        endDate: getLocalBoardDate(endsAt),
        deliveryMode: 'ONLINE',
        meetingLink: 'https://example.com/private',
        location: 'Online',
        registrationOpen: true,
        registrationDeadlineAt: new Date(now - 10800000),
        capacity: 10,
        issuesCertificate: true,
        isFree: true,
        memberFee: '0.00',
        nonMemberFee: '0.00',
        revision: 2,
      },
    });
    const add = (
      accountId: string,
      status: EventRegistrationStatus = 'CONFIRMED',
      organizer = false,
    ) =>
      prisma.eventRegistration.create({
        data: {
          eventId: event.id,
          accountId,
          status,
          generation: 2,
          registeredRevision: event.revision,
          registeredAt: new Date(now - 18000000),
          confirmedAt: status === 'CONFIRMED' ? new Date(now - 14400000) : null,
          paymentStatus:
            status === 'PENDING_PAYMENT' ? 'PENDING' : 'NOT_REQUIRED',
          amountDue: status === 'PENDING_PAYMENT' ? '10.00' : '0.00',
          participationType: organizer ? 'ORGANIZER' : 'ATTENDEE',
          organizerClubIds: organizer ? [clubId] : [],
          quotedTier: organizer ? 'ORGANIZER' : 'NON_MEMBER',
          eligibilitySnapshot: { eligible: true },
        },
      });
    const attendee = await add(students[0]);
    return { event, id: event.id, attendee, add };
  }
  async function joint(id: string) {
    await prisma.eventClub.create({
      data: {
        eventId: id,
        clubId: partner.id,
        status: 'ACCEPTED',
        acceptedRevision: 2,
        invitedByAccountId: admin.account.id,
        respondedByAccountId: collaborator.account.id,
        respondedAt: new Date(),
      },
    });
  }
  const listPath = '/students/me/certificates';
  const detailPath = (id: string) => '/certificates/' + id;
  const get = (path: string, token = studentToken) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', 'Bearer ' + token);
  const own = (path: string, token = studentToken) =>
    get(path, token)
      .expect(200)
      .expect('Cache-Control', 'private, no-store')
      .expect('Pragma', 'no-cache');
  type Certificate = Awaited<ReturnType<typeof rows>>[number];
  const mine: Certificate[] = [];
  let other: Certificate, clubToken: string;
  beforeAll(async () => {
    const legacy = await staff('CLUB');
    clubToken = await createAccessToken(legacy.id, legacy.role);
    const now = Date.now();
    for (const offset of [3000, 1000, 1000]) {
      const f = await fixture();
      await joint(f.id);
      await mark(f.id, f.attendee.id).expect(200);
      if (!mine.length) {
        const organizer = await f.add(admin.account.id, 'CONFIRMED', true);
        await mark(f.id, organizer.id).expect(200);
      }
      await finalize(f.id);
      // Force an exact issuance tie, always later than the real finalization.
      const time = jest
        .spyOn(lock, 'getEventTransactionTime')
        .mockResolvedValue(new Date(now + 60000 - offset));
      try {
        await issue(f.id).expect(200);
      } finally {
        time.mockRestore();
      }
      const batch = await rows(f.id);
      mine.push(batch.find((c) => c.registrationId === f.attendee.id)!);
      if (batch.length === 2)
        other = batch.find((c) => c.registrationId !== f.attendee.id)!;
    }
  }, 30000);
  function projection(c: Certificate) {
    const s = JSON.parse(JSON.stringify(c.snapshot));
    const { id, title, category, startsAt, endsAt, startDate, endDate } =
      s.event;
    const summary = {
      id: c.id,
      certificateNumber: c.certificateNumber,
      event: { id, title, category, startsAt, endsAt, startDate, endDate },
      participationType: s.participation.type,
      primaryClub: s.primaryClub,
      issuedAt: c.issuedAt.toISOString(),
      documentAvailable: true,
    };
    return {
      summary,
      detail: {
        ...summary,
        recipientName: s.recipient.name,
        collaboratingClubs: s.collaboratingClubs,
        templateVersion: c.templateVersion,
        ...(s.version === 2
  ? {
      certificateConfiguration:
        s.certificateConfiguration,
    }
  : {}),
      },
    };
  }

  it('requires authenticated student accounts on both routes', async () => {
    for (const path of [listPath, detailPath(mine[0].id)]) {
      await request(app.getHttpServer()).get(path).expect(401);
      for (const token of [deanshipToken, supervisorToken, clubToken])
        await get(path, token).expect(403);
    }
  });
  it('conceals foreign certificates and ignores ownership overrides', async () => {
    const missing = await get(detailPath(randomUUID())).expect(404);
    const foreign = await get(detailPath(other.id)).expect(404);
    expect(foreign.body).toEqual(missing.body);
    await get(detailPath('malformed')).expect(400);
    for (const query of [
      { accountId: admin.account.id },
      { studentId: admin.student.id },
    ]) {
      await get(listPath).query(query).expect(400);
      await get(detailPath(other.id)).query(query).expect(404);
      expect(
        (await get(detailPath(mine[0].id)).query(query).expect(200)).body,
      ).toEqual(projection(mine[0]).detail);
    }
  });
  it('returns only immutable public fields for each owner and both participation types', async () => {
    for (const [c, token, role] of [
      [mine[0], studentToken, 'ATTENDEE'],
      [other, admin.token, 'ORGANIZER'],
    ] as const) {
      const expected = projection(c);
      expect(expected.detail.participationType).toBe(role);
      for (let i = 0; i < 2; i++)
        expect((await own(detailPath(c.id), token)).body).toEqual(
          expected.detail,
        );
      expect((await own(listPath, token)).body.items).toContainEqual(
        expected.summary,
      );
    }
    expect((await own(listPath, admin.token)).body).toEqual({
      items: [projection(other).summary],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });
  it('keeps totals owner-scoped and orders tied certificates by descending UUID across pages', async () => {
    expect(mine[1].issuedAt).toEqual(mine[2].issuedAt);
    const ordered = [...mine]
      .sort(
        (a, b) =>
          b.issuedAt.getTime() - a.issuedAt.getTime() ||
          b.id.localeCompare(a.id),
      )
      .map((c) => projection(c).summary);
    expect((await own(listPath)).body).toEqual({
      items: ordered,
      pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
    });
    for (const [page, limit] of [
      [1, 1],
      [2, 1],
      [3, 1],
      [1, 2],
      [2, 2],
      [3, 2],
      [1, 100],
      [1, 1],
    ]) {
      expect(
        (await own(listPath + '?page=' + page + '&limit=' + limit)).body,
      ).toEqual({
        items: ordered.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, total: 3, totalPages: Math.ceil(3 / limit) },
      });
    }
  });
  it.each([
    'page=0',
    'page=-2',
    'limit=-1',
    'limit=0',
    'page=1.5',
    'limit=2.5',
    'limit=101',
    'page=9007199254740992',
    'page=2147483649&limit=1',
    'page=abc',
    'limit=NaN',
    'page=Infinity',
    'page=',
    'limit=',
    'page=1&page=2',
  ])('rejects invalid pagination %s', async (query) => {
    const r = await get(listPath + '?' + query).expect(400);
    expect(r.text).not.toContain(mine[0].certificateNumber);
  });
  it('returns an empty list through registration, attendance and finalization without issuance', async () => {
    const f = await fixture();
    const reg = await f.add(students[1]);
    const token = await createAccessToken(students[1], 'STUDENT');
    const check = async () => {
      expect((await own(listPath, token)).body).toEqual({
        items: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
      await get(detailPath(reg.id), token).expect(404);
      expect(await rows(f.id)).toEqual([]);
    };
    await check();
    await mark(f.id, reg.id).expect(200);
    await check();
    await finalize(f.id);
    await check();
  });

  it('preserves earned organizer content after historical fixture changes and real club archival', async () => {
    const c = await club(),
      actor = await createEffectiveAdmin(c.id, deanId);
    const f = await fixture(c.id);
    const reg = await f.add(actor.account.id, 'CONFIRMED', true);
    await post(f.id, 'attendance/manual', actor.token)
      .send({ registrationId: reg.id, present: true })
      .expect(200);
    await post(f.id, 'attendance/finalize', actor.token).expect(200);
    await issue(f.id, actor.token).expect(200);
    const [cert] = await rows(f.id);
    const check = async () => {
      expect((await own(detailPath(cert.id), actor.token)).body).toEqual(
        projection(cert).detail,
      );
      expect((await own(listPath, actor.token)).body.items).toEqual([
        projection(cert).summary,
      ]);
      expect(await rows(f.id)).toEqual([cert]);
    };
    await check();
    await prisma.universityStudent.update({
      where: { id: actor.student.id },
      data: { fullName: 'New QA name' },
    });
    await prisma.club.update({
      where: { id: c.id },
      data: { name: 'Renamed ' + c.id },
    });
    await prisma.event.update({
      where: { id: f.id },
      data: { title: 'New QA title' },
    });
    await prisma.eventRegistration.update({
      where: { id: reg.id },
      data: { status: 'CANCELLED' },
    });
    const yesterday = new Date(Date.now() - 86400000);
    await prisma.boardAppointment.update({
      where: { id: actor.appointment.id },
      data: {
        startDate: getLocalBoardDate(new Date(Date.now() - 10 * 86400000)),
        endDate: getLocalBoardDate(yesterday),
      },
    });
    expect(
      (
        await prisma.membership.updateMany({
          where: { clubId: c.id, studentId: actor.student.id },
          data: { expiresAt: yesterday },
        })
      ).count,
    ).toBe(1);
    await check();
    await app.get(ClubsService).archive(c.id);
    expect(
      (await prisma.club.findUniqueOrThrow({ where: { id: c.id } })).status,
    ).toBe('ARCHIVED');
    await check();
  });

  it('omits unneeded private snapshot fields from both responses', async () => {
    const c = mine[0],
      s = JSON.parse(JSON.stringify(c.snapshot));
    const sentinel = 'private-' + randomUUID();
    Object.assign(s, {
      payment: sentinel,
      tokenDigest: sentinel,
      shortCode: sentinel,
      opaqueToken: sentinel,
      issuedByAccountId: admin.account.id,
    });
    s.event.meetingLink = sentinel;
    s.recipient.email = sentinel;
    await prisma.certificate.update({
      where: { id: c.id },
      data: { snapshot: s },
    });
    try {
      for (const path of [listPath, detailPath(c.id)]) {
        const res = await own(path);
        expect(res.text).not.toContain(sentinel);
        expect(res.text).not.toContain(admin.account.id);
        expect(res.text).not.toContain(other.certificateNumber);
      }
    } finally {
      await prisma.certificate.update({
        where: { id: c.id },
        data: { snapshot: c.snapshot as Prisma.InputJsonValue },
      });
    }
  });
  it.each([
    'certificateNumber',
    'templateVersion',
    'issuedAt',
    'recipient.accountId',
    'event.id',
    'participation.registrationId',
    'participation.generation',
    'attendance.id',
    'participation.type',
    'event.startsAt',
    'event.endDate',
    'recipient.name',
    'collaboratingClubs',
    'recipient.studentId',
  ])(
    'rejects inconsistent snapshot %s without disclosing contents',
    async (field) => {
      const c = mine[0],
        s = JSON.parse(JSON.stringify(c.snapshot));
      const secret = 'QA-private-' + randomUUID();
      s.event.title = secret;
      const [section, key] = field.split('.');
      if (field === 'recipient.studentId') {
        s.recipient.studentId = admin.student.id;
        s.recipient.name = admin.student.fullName;
      } else if (field === 'recipient.name') s.recipient.name = ' ';
      else if (field === 'event.endDate') s.event.endDate = '2026-02-30';
      else if (field === 'participation.generation')
        s.participation.generation++;
      else if (key) s[section][key] = randomUUID();
      else s[section] = secret;
      await prisma.certificate.update({
        where: { id: c.id },
        data: { snapshot: s },
      });
      try {
        await get(detailPath(c.id), admin.token).expect(404);
        const results = await Promise.all([
          get(listPath),
          get(detailPath(c.id)),
        ]);
        expect(
          results.map((r) => ({
            status: r.status,
            code: r.body.code,
            privateTitle: r.text.includes(secret),
            otherName: r.text.includes(admin.student.fullName),
          })),
        ).toEqual(
          [0, 1].map(() => ({
            status: 500,
            code: 'CERTIFICATE_SNAPSHOT_INVALID',
            privateTitle: false,
            otherName: false,
          })),
        );
        for (const r of results)
          expect(r.body).toEqual({
            code: 'CERTIFICATE_SNAPSHOT_INVALID',
            message: 'The certificate information is unavailable.',
          });
      } finally {
        await prisma.certificate.update({
          where: { id: c.id },
          data: { snapshot: c.snapshot as Prisma.InputJsonValue },
        });
      }
    },
  );
});
