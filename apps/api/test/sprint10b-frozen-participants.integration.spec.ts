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
  generateEventInvitationCredentials,
  buildEventInvitationQrPayload,
} from '../src/shared/events/event-invitation-credentials';

import {
  protectEventInvitationCredentials,
  digestEventInvitationShortCode,
} from '../src/shared/events/event-invitation-protection';
import { EventRegistrationStatus } from '../src/generated/prisma/client';
describe('Sprint 10B frozen participant integrity', () => {
  let app: INestApplication;
  let prisma: PrismaService;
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
    primary = await club();
    admin = await createEffectiveAdmin(primary.id, deanId);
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
  let admin: Admin;
  let primary: Awaited<ReturnType<typeof club>>;
  let deanId: string;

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
  it.each(['missing', 'unrelated', 'hidden presence'])(
    'rejects the whole batch for a last participant with %s',
    async (kind) => {
      const { id, attendee, add } = await fixture();
      const last = await add(students[1]);
      await mark(id, attendee.id).expect(200);
      if (kind === 'hidden presence') await mark(id, last.id).expect(200);
      await finalize(id);
      const snapshot = JSON.parse(
        JSON.stringify((await read(id)).attendanceFinalizationSnapshot),
      );
      const first = snapshot.participants.find(
        (p: { registrationId: string }) => p.registrationId === attendee.id,
      );
      const bad = snapshot.participants.find(
        (p: { registrationId: string }) => p.registrationId === last.id,
      );
      expect(first).toMatchObject({
        status: 'PRESENT',
        attendanceId: expect.any(String),
      });
      if (kind === 'hidden presence') {
        expect(
          await prisma.attendance.findUniqueOrThrow({
            where: { id: bad.attendanceId },
          }),
        ).toMatchObject({
          registrationId: last.id,
          generation: bad.generation,
          status: 'PRESENT',
        });
        bad.status = 'ABSENT';
        bad.attendanceId = null;
      } else {
        expect(bad).toMatchObject({ status: 'ABSENT', attendanceId: null });
        bad.registrationId =
          kind === 'missing' ? randomUUID() : (await fixture()).attendee.id;
      }
      snapshot.participants = [first, bad];
      await prisma.event.update({
        where: { id },
        data: { attendanceFinalizationSnapshot: snapshot },
      });
      const result = await issue(id).expect(409);
      expect(result.body.code).toBe('CERTIFICATE_ATTENDANCE_INCONSISTENT');
      await empty(id);
    },
  );

  it('issues from verified in-person QR attendance', async () => {
    const { id, event, attendee } = await fixture();
    await prisma.event.update({
      where: { id },
      data: { deliveryMode: 'IN_PERSON', meetingLink: null, location: 'Hall' },
    });
    const credentials = generateEventInvitationCredentials();
    const scope = {
      eventId: id,
      registrationId: attendee.id,
      generation: attendee.generation,
    };
    const invitation = await prisma.eventInvitation.create({
      data: {
        ...scope,
        revision: event.revision,
        kind: 'QR',
        opaqueToken: protectEventInvitationCredentials(credentials, scope),
        tokenDigest: credentials.tokenDigest,
        shortCode: digestEventInvitationShortCode(id, credentials.shortCode),
      },
    });
    const check = await post(id, 'attendance/qr')
      .send({ payload: buildEventInvitationQrPayload(credentials.opaqueToken) })
      .expect(200);
    expect(
      await prisma.attendance.findUniqueOrThrow({
        where: { id: check.body.id },
      }),
    ).toMatchObject({
      method: 'QR',
      invitationId: invitation.id,
      status: 'PRESENT',
    });
    await finalize(id);
    expect((await issue(id).expect(200)).body.issuedCount).toBe(1);
    const batch = await rows(id);
    expect(batch).toHaveLength(1);
    expect(batch[0]).toMatchObject({
      registrationId: attendee.id,
      generation: attendee.generation,
      attendanceId: check.body.id,
      snapshot: {
        event: { id, revision: event.revision },
        attendance: { id: check.body.id },
        participation: { type: 'ATTENDEE' },
      },
    });
    for (const secret of [
      credentials.shortCode,
      credentials.opaqueToken,
      credentials.tokenDigest,
    ])
      expect(JSON.stringify(batch[0].snapshot)).not.toContain(secret);
  });

  it('serializes concurrent finalization and issuance', async () => {
    const { id, attendee } = await fixture();
    await mark(id, attendee.id).expect(200);
    const [closed, batch] = await Promise.all([finalize(id), issue(id)]);
    expect(closed.body.presentCount).toBe(1);
    expect([200, 409]).toContain(batch.status);
    if (batch.status === 409) {
      expect(batch.body.code).toBe('ATTENDANCE_NOT_FINALIZED');
      await empty(id);
    } else {
      expect(batch.body).toMatchObject({
        issuedCount: 1,
        alreadyIssued: false,
      });
    }
    const subsequent = await issue(id).expect(200);
    expect(subsequent.body).toMatchObject({
      issuedCount: 1,
      alreadyIssued: batch.status === 200,
    });
    const event = await read(id);
    expect(event.certificatesIssuedAt!.getTime()).toBeGreaterThanOrEqual(
      event.attendanceFinalizedAt!.getTime(),
    );
    expect(await rows(id)).toMatchObject([
      { registrationId: attendee.id, issuedAt: event.certificatesIssuedAt },
    ]);
  });
});
