import { INestApplication, ValidationPipe } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';

import request from 'supertest';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../../src/app.module';

import { ClubAdminAssignmentsService } from '../../src/modules/clubs/club-admin-assignments.service';

import { PrismaService } from '../../src/shared/prisma/prisma.service';

import { getLocalBoardDate } from '../../src/shared/membership/board-term';

import { trackTestDatabaseResource } from './test-database-resource';

import type { EventRegistrationStatus } from '../../src/generated/prisma/client';
import { assertSafeTestDatabaseUrl } from './test-database-safety';

export async function openCertificateApp() {
  assertSafeTestDatabaseUrl();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = trackTestDatabaseResource(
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

  return app;
}

// Unique actors and clubs for every test. The isolated Jest environment owns cleanup.
export async function certificateActors(app: INestApplication) {
  const prisma = app.get(PrismaService);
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
  const deanId = (await staff('DEANSHIP')).id;
  const primary = await club(), partner = await club();
  const admin = await createEffectiveAdmin(primary.id, deanId);
  const collaborator = await createEffectiveAdmin(partner.id, deanId);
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
  const studentToken = await createAccessToken(students[0], 'STUDENT');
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
        description: 'Attendance and certificate integration workshop.',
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
  const path = (id: string) => '/events/' + id + '/certificate-configuration';
  const fetchConfig = (id: string, token = admin.token) => get(path(id), token);
  const put = (id: string, body: object, token = admin.token) =>
    request(app.getHttpServer()).put(path(id)).set('Authorization', 'Bearer ' + token).send(body);
  const edit = (id: string, certificateConfiguration: unknown, token = admin.token) =>
    put(id, { certificateConfiguration }, token);
  const create = (body: object, token = admin.token) =>
    request(app.getHttpServer()).post('/events').set('Authorization', 'Bearer ' + token)
      .send({ organizerClubId: primary.id, ...body });

  function content() {
    const now = Date.now();
    return {
      title: 'Workshop ' + randomUUID(), description: 'Public workshop for registered university students.',
      category: 'WORKSHOP', deliveryMode: 'IN_PERSON', location: 'Workshop room',
      startsAt: new Date(now + 30 * 86400000).toISOString(),
      endsAt: new Date(now + 30 * 86400000 + 3600000).toISOString(),
      registrationDeadlineAt: new Date(now + 29 * 86400000).toISOString(),
      registrationOpen: true, capacity: 50, eligibility: 'ALL_STUDENTS',
      eligibleFacultyIds: [], eligibleMajorIds: [], isFree: false,
      memberFee: '10.00', nonMemberFee: '20.00', issuesCertificate: true,
    };
  }


  return {
    app, prisma, primary, partner, admin, collaborator, deanId, students, studentToken,
    createAccessToken, issue, mark, finalize, read, rows, empty, fixture, joint,
    listPath, detailPath, get, own, fetchConfig, edit, create, content,
  };
}
export type Actors = Awaited<ReturnType<typeof certificateActors>>;
