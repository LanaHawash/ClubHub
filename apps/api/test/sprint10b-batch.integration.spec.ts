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
import { EventCertificatesService } from '../src/modules/events/event-certificates.service';
import { EventAttendanceAccessService } from '../src/modules/events/event-attendance-access.service';
import {
  EventRosterService,
} from '../src/modules/events/event-roster.service';

import {
  CertificatePdfService,
} from '../src/modules/events/certificate-pdf.service';

describe('Sprint 10B certificate batch', () => {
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
    for (let i = 0; i < 6; i++) {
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

  const staff = (role: 'SUPERVISOR' | 'DEANSHIP') =>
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
  async function ready() {
    const f = await fixture();
    const organizer = await f.add(admin.account.id, 'CONFIRMED', true);
    await mark(f.id, f.attendee.id).expect(200);
    await mark(f.id, organizer.id).expect(200);
    await finalize(f.id);
    return { ...f, organizer };
  }
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects anonymous and non-primary actors, malformed and unknown IDs', async () => {
    const { id } = await fixture();
    await joint(id);
    await finalize(id);
    await request(app.getHttpServer())
      .post('/events/' + id + '/certificates')
      .expect(401);
    for (const token of [
      studentToken,
      outsider.token,
      collaborator.token,
      supervisorToken,
      deanshipToken,
    ])
      await issue(id, token).expect(403);
    await issue('invalid').expect(400);
    await issue(unknownId).expect(404);
    await empty(id);
    await issue(id).expect(200);
  });

  it.each(['revoked', 'expired'])(
    'denies a formerly effective %s admin',
    async (state) => {
      const c = await club(),
        actor = await createEffectiveAdmin(c.id, deanId);
      const { id } = await fixture(c.id);
      await post(id, 'attendance/finalize', actor.token).expect(200);
      if (state === 'revoked')
        await prisma.clubAdminAssignment.updateMany({
          where: { clubId: c.id, accountId: actor.account.id },
          data: { revokedAt: new Date(), revokedById: deanId },
        });
      else
        await prisma.boardAppointment.update({
          where: { id: actor.appointment.id },
          data: {
            startDate: getLocalBoardDate(new Date(Date.now() - 10 * 86400000)),
            endDate: getLocalBoardDate(new Date(Date.now() - 86400000)),
          },
        });
      await issue(id, actor.token).expect(403);
      await empty(id);
    },
  );

  it('requires conclusion and then finalization', async () => {
    const { id, event } = await fixture();
    const time = jest
      .spyOn(lock, 'getEventTransactionTime')
      .mockResolvedValue(new Date(event.endsAt!.getTime() - 1));
    expect((await issue(id).expect(409)).body.code).toBe('EVENT_NOT_CONCLUDED');
    time.mockResolvedValue(event.endsAt!);
    expect((await issue(id).expect(409)).body.code).toBe(
      'ATTENDANCE_NOT_FINALIZED',
    );
    await empty(id);
    await finalize(id);
    await issue(id).expect(200);
    expect((await read(id)).certificatesIssuedAt).toEqual(event.endsAt);
  });

  it.each(['calendar', 'start'])(
    'uses the existing %s fallback at the exact boundary',
    async (mode) => {
      const { id, event } = await fixture();
      const endDate =
        mode === 'calendar' ? new Date('2030-01-10T00:00:00Z') : null;
      await prisma.event.update({
        where: { id },
        data: { endsAt: null, endDate },
      });
      const boundary = endDate
        ? new Date('2030-01-10T22:00:00Z')
        : event.startsAt!;
      const time = jest
        .spyOn(lock, 'getEventTransactionTime')
        .mockResolvedValue(new Date(boundary.getTime() - 1));
      expect((await issue(id).expect(409)).body.code).toBe(
        'EVENT_NOT_CONCLUDED',
      );
      time.mockResolvedValue(boundary);
      await finalize(id);
      await issue(id).expect(200);
      expect((await read(id)).certificatesIssuedAt).toEqual(boundary);
    },
  );

  it.each([
    { issuesCertificate: false },
    { cancelledAt: new Date(), status: 'CANCELLED' as const },
    { legacyHistorical: true },
    { registrationOpen: false },
  ])('rejects unavailable event %j', async (data) => {
    const { id } = await fixture();
    await finalize(id);
    await prisma.event.update({ where: { id }, data });
    expect((await issue(id).expect(409)).body.code).toBe(
      'CERTIFICATES_NOT_AVAILABLE',
    );
    await empty(id);
  });

  it('issues only frozen present identities, ignores recipient input and preserves immutable values', async () => {
    const { id, attendee, add, event } = await fixture();
    await joint(id);
    const pending = await club();
    await prisma.eventClub.create({
      data: {
        eventId: id,
        clubId: pending.id,
        status: 'PENDING',
        invitedByAccountId: admin.account.id,
      },
    });
    const organizer = await add(admin.account.id, 'CONFIRMED', true);
    const absent = await add(students[1]);
    await add(students[2], 'PENDING_PAYMENT');
    await add(students[3], 'EXPIRED');
    await add(students[4], 'CANCELLED');
    const corrected = await add(students[5]);
    for (const reg of [attendee, organizer, corrected])
      await mark(id, reg.id).expect(200);
    await mark(id, corrected.id, false).expect(200);
    expect((await finalize(id)).body).toMatchObject({
      totalConfirmed: 4,
      presentCount: 2,
      absentCount: 2,
    });
    const frozen = await read(id);
    await prisma.eventRegistration.update({
      where: { id: attendee.id },
      data: { status: 'CANCELLED' },
    });
    const state = () =>
      prisma.eventRegistration.findMany({
        where: { eventId: id },
        orderBy: { id: 'asc' },
        include: {
          attendanceRecords: true,
          refunds: true,
          payments: true,
          invitations: true,
        },
      });
    const before = await state();
    const res = await issue(id)
      .send({ registrationIds: [absent.id], recipients: [absent.accountId] })
      .expect(200);
    expect(res.body).toMatchObject({
      issuedCount: 2,
      alreadyIssued: false,
      issuedByAccountId: admin.account.id,
    });
    expect(res.headers['cache-control']).toBe('private, no-store');
    const batch = await rows(id);
    expect(batch.map((c) => c.registrationId).sort()).toEqual(
      [attendee.id, organizer.id].sort(),
    );
    const after = await read(id);
    expect(after).toEqual({
      ...frozen,
      certificateConfiguration: {
  version: 1,

  layout: 'classic',

  title: 'Certificate of Participation',

  presentedToLabel: 'Presented to',

  description: null,

  preparedBy: null,

  hostingInstitution: null,

  presenter: null,

  appearance: {
    backgroundColor: '#FFFDF7',
    textColor: '#1A1028',
    accentColor: '#8A5A24',
    borderStyle: 'double',
  },

  showEventDate: true,

  signOff: null,
},
      updatedAt: after.updatedAt,
      certificatesIssuedAt: new Date(res.body.issuedAt),
      certificatesIssuedByAccountId: admin.account.id,
    });
    expect(await state()).toEqual(before);
    for (const reg of [attendee, organizer]) {
      const c = batch.find((c) => c.registrationId === reg.id)!;
      const a = before.find((r) => r.id === reg.id)!.attendanceRecords[0];
      const student = (
        await prisma.account.findUniqueOrThrow({
          where: { id: reg.accountId },
          include: { universityStudent: true },
        })
      ).universityStudent!;
      expect(c).toMatchObject({
        generation: reg.generation,
        attendanceId: a.id,
        issuedByAccountId: admin.account.id,
        issuedAt: after.certificatesIssuedAt,
        certificateNumber: expect.stringMatching(/.+/),
       templateVersion: 'clubhub-certificate-v2',
      });
     expect(c.snapshot).toEqual({
  version: 2,
        certificateNumber: c.certificateNumber,
        recipient: {
          accountId: reg.accountId,
          studentId: student.id,
          name: student.fullName,
        },
        event: {
          id,
          title: event.title,
          category: event.category,
          revision: event.revision,
          startsAt: event.startsAt!.toISOString(),
          endsAt: event.endsAt!.toISOString(),
          startDate: event.startDate!.toISOString().slice(0, 10),
          endDate: event.endDate!.toISOString().slice(0, 10),
        },
        participation: {
          type: reg.participationType,
          registrationId: reg.id,
          generation: reg.generation,
        },
        attendance: { id: a.id, markedAt: a.markedAt.toISOString() },
        primaryClub: { id: primary.id, name: primary.name },
        collaboratingClubs: [{ id: partner.id, name: partner.name }],
        issuedAt: res.body.issuedAt,
        templateVersion: c.templateVersion,
        certificateConfiguration: {
  version: 1,

  layout: 'classic',

  title: 'Certificate of Participation',

  presentedToLabel: 'Presented to',

  description: null,

  preparedBy: null,

  hostingInstitution: null,

  presenter: null,

  appearance: {
    backgroundColor: '#FFFDF7',
    textColor: '#1A1028',
    accentColor: '#8A5A24',
    borderStyle: 'double',
  },

  showEventDate: true,

  signOff: null,
},
      });
    }
    await prisma.universityStudent.update({
      where: { id: admin.student.id },
      data: { fullName: 'Changed name' },
    });
    for (const c of [primary, partner])
      await prisma.club.update({
        where: { id: c.id },
        data: { name: 'Changed ' + c.id },
      });
    await prisma.event.update({
      where: { id },
      data: { title: 'Changed title' },
    });
    await mark(id, attendee.id, false).expect(409);
    expect((await issue(id).expect(200)).body).toEqual({
      ...res.body,
      alreadyIssued: true,
    });
    expect(await rows(id)).toEqual(batch);
    expect(await state()).toEqual(before);
  });

  it('serializes four competing issuers and preserves rows on replay', async () => {
    const { id } = await ready();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => issue(id).expect(200)),
    );
    expect(results.filter((r) => r.body.alreadyIssued === false)).toHaveLength(
      1,
    );
    const original = results.find((r) => !r.body.alreadyIssued)!.body;
    const batch = await rows(id);
    expect(batch).toHaveLength(2);
    expect(new Set(batch.map((c) => c.certificateNumber)).size).toBe(2);
    for (const r of results)
      expect(r.body).toEqual({
        ...original,
        alreadyIssued: r !== results.find((x) => !x.body.alreadyIssued),
      });
    expect((await issue(id).expect(200)).body).toEqual({
      ...original,
      alreadyIssued: true,
    });
    expect(await rows(id)).toEqual(batch);
  });

  it('never carries old attendance into a newer generation and completes an empty batch once', async () => {
    const { id, attendee } = await fixture();
    await mark(id, attendee.id).expect(200);
    await prisma.eventRegistration.update({
      where: { id: attendee.id },
      data: { generation: 3 },
    });
    expect((await finalize(id)).body).toMatchObject({
      presentCount: 0,
      absentCount: 1,
    });
    const first = await issue(id).expect(200);
    expect(first.body).toMatchObject({ issuedCount: 0, alreadyIssued: false });
    expect((await issue(id).expect(200)).body).toEqual({
      ...first.body,
      alreadyIssued: true,
    });
    expect(await rows(id)).toEqual([]);
    expect(await read(id)).toMatchObject({
      certificatesIssuedAt: new Date(first.body.issuedAt),
      certificatesIssuedByAccountId: admin.account.id,
    });
  });

  it.each([
    'attendanceId',
    'generation',
    'participationType',
    'eventRevision',
    'markedAt',
  ])('rejects inconsistent present %s', async (field) => {
    const { id, attendee } = await ready();
    const e = await read(id);
    const snapshot = JSON.parse(
      JSON.stringify(e.attendanceFinalizationSnapshot),
    );
    const p = snapshot.participants.find(
      (r: { registrationId: string }) => r.registrationId === attendee.id,
    );
    if (field === 'markedAt')
      await prisma.attendance.update({
        where: { id: p.attendanceId },
        data: { markedAt: new Date(e.attendanceFinalizedAt!.getTime() + 1000) },
      });
    else {
      p[field] =
        field === 'attendanceId'
          ? randomUUID()
          : field === 'participationType'
            ? 'ORGANIZER'
            : 1;
      await prisma.event.update({
        where: { id },
        data: { attendanceFinalizationSnapshot: snapshot },
      });
    }
    const result = await issue(id);
    expect({
      status: result.status,
      count: (await rows(id)).length,
      issued: (await read(id)).certificatesIssuedAt,
    }).toEqual({ status: 409, count: 0, issued: null });
    await empty(id);
  });

  it('fails closed when a frozen absent reference to corrected attendance is broken', async () => {
    const { id, attendee, add } = await fixture();
    const corrected = await add(students[1]);
    await mark(id, attendee.id).expect(200);
    await mark(id, corrected.id).expect(200);
    await mark(id, corrected.id, false).expect(200);
    await finalize(id);
    const snapshot = JSON.parse(
      JSON.stringify((await read(id)).attendanceFinalizationSnapshot),
    );
    const p = snapshot.participants.find(
      (r: { registrationId: string }) => r.registrationId === corrected.id,
    );
    expect(p).toMatchObject({
      status: 'ABSENT',
      attendanceId: expect.any(String),
    });
    p.attendanceId = randomUUID();
    await prisma.event.update({
      where: { id },
      data: { attendanceFinalizationSnapshot: snapshot },
    });
    await request(app.getHttpServer())
      .get('/events/' + id + '/attendance')
      .set('Authorization', 'Bearer ' + admin.token)
      .expect(409);
    const result = await issue(id);
    expect({
      status: result.status,
      count: (await rows(id)).length,
      marked: !!(await read(id)).certificatesIssuedAt,
    }).toEqual({ status: 409, count: 0, marked: false });
  });

  it('rejects a frozen ABSENT status contradicting a present attendance row', async () => {
    const { id, organizer } = await ready();
    const snapshot = JSON.parse(
      JSON.stringify((await read(id)).attendanceFinalizationSnapshot),
    );
    const participant = snapshot.participants.find(
      (p: { registrationId: string }) => p.registrationId === organizer.id,
    );
    expect(participant.status).toBe('PRESENT');
    const original = await prisma.attendance.findUniqueOrThrow({
      where: { id: participant.attendanceId },
    });
    expect(original).toMatchObject({
      status: 'PRESENT',
      registrationId: organizer.id,
      generation: participant.generation,
    });
    participant.status = 'ABSENT';
    await prisma.event.update({
      where: { id },
      data: { attendanceFinalizationSnapshot: snapshot },
    });
    await request(app.getHttpServer())
      .get('/events/' + id + '/attendance')
      .set('Authorization', 'Bearer ' + admin.token)
      .expect(409);
    const result = await issue(id);
    const batch = await rows(id);
    expect({
      status: result.status,
      count: batch.length,
      marked: !!(await read(id)).certificatesIssuedAt,
      organizerIssued: batch.some(c => c.registrationId === organizer.id),
    }).toEqual({ status: 409, count: 0, marked: false, organizerIssued: false });
  });

  it('rejects orphaned certificates without completing the batch', async () => {
    const { id } = await ready();
    await issue(id).expect(200);
    const batch = await rows(id);
    await prisma.event.update({
      where: { id },
      data: { certificatesIssuedAt: null, certificatesIssuedByAccountId: null },
    });
    expect((await issue(id).expect(409)).body.code).toBe(
      'CERTIFICATE_BATCH_INCONSISTENT',
    );
    expect(await rows(id)).toEqual(batch);
    expect((await read(id)).certificatesIssuedAt).toBeNull();
  });

  it.each(['rows', 'marker'])(
    'rolls back both rows and markers on a database error writing %s',
    async (stage) => {
      const { id } = await ready();
      let inserted = 0,
        markerAttempted = false;
      const db = prisma.$extends({
        query: {
          certificate: {
            async createMany({ args, query }) {
              if (stage === 'rows' && Array.isArray(args.data))
                args.data[1].certificateNumber = args.data[0].certificateNumber;
              const result = await query(args);
              inserted = result.count;
              return result;
            },
          },
          event: {
            async update({ args, query }) {
              markerAttempted = true;
              if (stage === 'marker')
                args.data.certificatesIssuedByAccountId = unknownId;
              return query(args);
            },
          },
        },
      });
    const service = new EventCertificatesService(
  db as unknown as PrismaService,
  app.get(EventAttendanceAccessService),
  app.get(EventRosterService),
  app.get(CertificatePdfService),
);
      await expect(
        service.issueCertificates(id, admin.account.id),
      ).rejects.toMatchObject({ code: stage === 'rows' ? 'P2002' : 'P2003' });
      expect(inserted).toBe(stage === 'marker' ? 2 : 0);
      expect(markerAttempted).toBe(stage === 'marker');
      await empty(id);
    },
  );

  it('retries a simulated P2034 once and commits one complete batch', async () => {
    const { id } = await ready();
    const clock = jest
      .spyOn(lock, 'getEventTransactionTime')
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('QA conflict', {
          code: 'P2034',
          clientVersion: Prisma.prismaVersion.client,
        }),
      );
    await issue(id).expect(200);
// First preparation attempt fails with P2034.
// Retried preparation succeeds.
// Final commit revalidates using a new transaction.
    expect(clock).toHaveBeenCalledTimes(3);
    expect(await rows(id)).toHaveLength(2);
  });
});
