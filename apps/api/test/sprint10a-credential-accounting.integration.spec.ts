import { Prisma } from '../src/generated/prisma/client';
import { EventAttendanceAttemptsService } from '../src/modules/events/event-attendance-attempts.service';
import * as lock from '../src/shared/events/event-lock';
import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';

import request from 'supertest';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../src/app.module';

import {
  ClubAdminAssignmentsService,
} from '../src/modules/clubs/club-admin-assignments.service';

import {
  PrismaService,
} from '../src/shared/prisma/prisma.service';

import {
  getLocalBoardDate,
} from '../src/shared/membership/board-term';

import {
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

import {
  generateEventInvitationCredentials,
  buildEventInvitationQrPayload,
} from '../src/shared/events/event-invitation-credentials';

import {
  protectEventInvitationCredentials,
  digestEventInvitationShortCode,
} from '../src/shared/events/event-invitation-protection';


describe('Sprint 10 - Attendance HTTP integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let eventId: string;
  let registrationId: string;

  let studentToken: string;
  let deanshipToken: string;

  const unknownId = randomUUID();

  async function createEffectiveAdmin(
  clubId: string,
  deanshipId: string,
) {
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

      startDate: getLocalBoardDate(
        new Date(now - day),
      ),

      endDate: getLocalBoardDate(
        new Date(now + 90 * day),
      ),
    },
  });

  const adminService =
    app.get(ClubAdminAssignmentsService);

  await adminService.assignAdmin(
    clubId,
    {
      boardAppointmentId: appointment.id,
      position: 'SECOND_ADMIN',
    },
    deanshipId,
  );

  const token = await createAccessToken(
    account.id,
    'STUDENT',
  );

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
        secret: config.getOrThrow<string>(
          'JWT_ACCESS_SECRET',
        ),
        expiresIn: '30m',
      },
    );
  }

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL is required.',
      );
    }

    const target = new URL(databaseUrl);

    if (
      !['localhost', '127.0.0.1']
        .includes(target.hostname) ||
      target.port !== '5433' ||
      target.pathname !== '/clubhub_test'
    ) {
      throw new Error(
        'Attendance integration tests require the isolated clubhub_test database.',
      );
    }

    const moduleRef =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = trackTestDatabaseResource(
      moduleRef.createNestApplication(),
      application => application.close(),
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

    const suffix = randomUUID().slice(0, 8);
    const now = new Date();

    const startsAt = new Date(
      now.getTime() - 7_200_000,
    );

    const endsAt = new Date(
      now.getTime() - 3_600_000,
    );

    const fixtures =
      await prisma.$transaction(async tx => {
        const faculty = await tx.faculty.create({
          data: {
            name: `S10 Faculty ${suffix}`,
          },
        });

        const major = await tx.major.create({
          data: {
            name: `S10 Major ${suffix}`,
            facultyId: faculty.id,
          },
        });

        const email =
          `s10-student-${suffix}@example.com`;

        const student = await tx.account.create({
          data: {
            email,
            role: 'STUDENT',
            status: 'ACTIVE',
            passwordHash: 'integration-test-only',

            universityStudent: {
              create: {
                email,
                universityId: `S10${suffix}`,
                fullName: 'Sprint 10 Test Student',
                majorId: major.id,
              },
            },
          },
        });

        const deanship = await tx.account.create({
          data: {
            email:
              `s10-deanship-${suffix}@example.com`,

            role: 'DEANSHIP',
            status: 'ACTIVE',
            passwordHash: 'integration-test-only',
          },
        });

        const club = await tx.club.create({
          data: {
            name: `Sprint 10 Club ${suffix}`,

            description:
              'Attendance integration test club.',

            classification: 'GENERAL',

            contactEmail:
              `s10-club-${suffix}@example.com`,
          },
        });

        const event = await tx.event.create({
          data: {
            clubId: club.id,

            createdByAccountId: deanship.id,

            status: 'PUBLISHED',

            publishedAt: new Date(
              startsAt.getTime() - 86_400_000,
            ),

            approvalRound: 1,

            title: 'Sprint 10 Attendance Workshop',

            description:
              'Isolated attendance integration test event.',

            category: 'WORKSHOP',

            startsAt,
            endsAt,

            startDate:
              getLocalBoardDate(startsAt),

            endDate:
              getLocalBoardDate(endsAt),

            deliveryMode: 'ONLINE',

            location: 'Online platform',

            meetingLink:
              'https://example.com/s10-private-meeting',

            registrationOpen: true,

            registrationDeadlineAt: new Date(
              startsAt.getTime() - 3_600_000,
            ),

            capacity: 10,

            issuesCertificate: true,

            isFree: true,

            memberFee: '0.00',
            nonMemberFee: '0.00',
          },
        });

        const registration =
          await tx.eventRegistration.create({
            data: {
              eventId: event.id,

              accountId: student.id,

              status: 'CONFIRMED',

              paymentStatus: 'NOT_REQUIRED',

              quotedTier: 'NON_MEMBER',

              amountDue: '0.00',

              registeredRevision: event.revision,

              confirmedAt: new Date(
                startsAt.getTime() - 7_200_000,
              ),

              eligibilitySnapshot: {
                eligible: true,
              },
            },
          });

        return {
          student,
          deanship,
          event,
          registration,
        };
      });

    eventId = fixtures.event.id;

    registrationId =
      fixtures.registration.id;

    studentToken = await createAccessToken(
      fixtures.student.id,
      'STUDENT',
    );

    deanshipToken = await createAccessToken(
      fixtures.deanship.id,
      'DEANSHIP',
    );
  });

describe('In-person attendance workflows', () => {
  let primaryToken: string;
  let primaryAccountId: string;
  let clubId: string;
  let creatorId: string;

  beforeAll(async () => {
    const source = await prisma.event.findUniqueOrThrow({
      where: { id: eventId },
    });

    if (!source.createdByAccountId) {
  throw new Error('Test event creator is missing.');
}

creatorId = source.createdByAccountId;

    const suffix = randomUUID().slice(0, 8);

    const club = await prisma.club.create({
      data: {
        name: `S10 QR Club ${suffix}`,
        description: 'In-person attendance test club.',
        classification: 'GENERAL',
        contactEmail: `s10-qr-${suffix}@example.com`,
      },
    });

    clubId = club.id;

    const admin = await createEffectiveAdmin(
      clubId,
      creatorId,
    );

    primaryToken = admin.token;
    primaryAccountId = admin.account.id;
  });

  async function createQrFixture(
    options: {
      future?: boolean;
      revoked?: boolean;
      outdatedRevision?: boolean;
      outdatedGeneration?: boolean;
      issuesCertificate?: boolean;
      organizer?: boolean;
    } = {},
  ) {
    const now = Date.now();
    const hour = 3_600_000;

    const startsAt = new Date(
      options.future
        ? now + hour
        : now - 2 * hour,
    );

    const endsAt = new Date(
      startsAt.getTime() + hour,
    );

    const owner =
      await prisma.eventRegistration.findUniqueOrThrow({
        where: { id: registrationId },
      });

    const event = await prisma.event.create({
      data: {
        clubId,
        createdByAccountId: creatorId,
        status: 'PUBLISHED',
        publishedAt: new Date(now - 86_400_000),
        approvalRound: 1,
        title: 'Sprint 10 QR Attendance Workshop',
        description: 'In-person attendance test fixture.',
        category: 'WORKSHOP',
        startsAt,
        endsAt,
        startDate: getLocalBoardDate(startsAt),
        endDate: getLocalBoardDate(endsAt),
        deliveryMode: 'IN_PERSON',
        location: 'University test hall',
        registrationOpen: true,
        registrationDeadlineAt: new Date(
          startsAt.getTime() - hour,
        ),
        capacity: 10,
        issuesCertificate:
          options.issuesCertificate ?? true,
        isFree: true,
        memberFee: '0.00',
        nonMemberFee: '0.00',
        revision: 2,
      },
    });

    const registration =
      await prisma.eventRegistration.create({
        data: {
          eventId: event.id,

          accountId: options.organizer
            ? primaryAccountId
            : owner.accountId,

          status: 'CONFIRMED',
          paymentStatus: 'NOT_REQUIRED',

          participationType: options.organizer
            ? 'ORGANIZER'
            : 'ATTENDEE',

          quotedTier: options.organizer
            ? 'ORGANIZER'
            : 'NON_MEMBER',

          organizerClubIds: options.organizer
            ? [clubId]
            : [],

          amountDue: '0.00',
          generation: 2,
          registeredRevision: event.revision,
          registeredAt: new Date(
            startsAt.getTime() - 2 * hour,
          ),
          confirmedAt: new Date(
            startsAt.getTime() - 2 * hour,
          ),
          eligibilitySnapshot: {
            eligible: true,
          },
        },
      });

    const credentials =
      generateEventInvitationCredentials();

    const generation =
      options.outdatedGeneration
        ? 1
        : registration.generation;

    const invitation =
      await prisma.eventInvitation.create({
        data: {
          eventId: event.id,
          registrationId: registration.id,
          generation,

          revision: options.outdatedRevision
            ? 1
            : event.revision,

          kind: 'QR',

          opaqueToken:
            protectEventInvitationCredentials(
              credentials,
              {
                eventId: event.id,
                registrationId: registration.id,
                generation,
              },
            ),

          tokenDigest: credentials.tokenDigest,

          shortCode:
            digestEventInvitationShortCode(
              event.id,
              credentials.shortCode,
            ),

          revokedAt: options.revoked
            ? new Date()
            : null,
        },
      });

    return {
      event,
      registration,
      invitation,

      payload: buildEventInvitationQrPayload(
        credentials.opaqueToken,
      ),

      shortCode: credentials.shortCode,
    };
  }

  const qr = (id: string, payload: string) =>
    request(app.getHttpServer())
      .post(`/events/${id}/attendance/qr`)
      .set('Authorization', `Bearer ${primaryToken}`)
      .send({ payload });

  const shortCode = (id: string, code: string) =>
    request(app.getHttpServer())
      .post(`/events/${id}/attendance/short-code`)
      .set('Authorization', `Bearer ${primaryToken}`)
      .send({ shortCode: code });

  const finalize = (id: string) => request(app.getHttpServer())
    .post('/events/' + id + '/attendance/finalize')
    .set('Authorization', 'Bearer ' + primaryToken);
  const wrong = (code: string) => code === 'ABCD2345' ? 'ABCD2346' : 'ABCD2345';
  const marks = (registrationId: string) =>
    prisma.attendance.count({ where: { registrationId } });

  afterEach(() => { jest.restoreAllMocks(); });

  const observe = () => jest.spyOn(app.get(EventAttendanceAttemptsService), 'recordFailure');

  it('counts QR failures once through rollback and allows a valid code at expiry', async () => {
    const f = await createQrFixture();
    const other = await createQrFixture();
    const id = f.event.id;
    const record = observe();
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    for (let i = 1; i <= 5; i++) {
      const res = await qr(id, i === 1 ? 'malformed' : other.payload).expect(400);
      expect(res.body.code).toBe('INVALID_ATTENDANCE_CREDENTIAL');
      expect(record).toHaveBeenCalledTimes(i);
      expect(record).toHaveBeenLastCalledWith(id, primaryAccountId);
    }
    await qr(id, other.payload).expect(429);
    clock.mockReturnValue(start + 59999);
    const denied = await shortCode(id, f.shortCode).expect(429);
    expect(denied.body).toMatchObject({code:'ATTENDANCE_ATTEMPTS_EXCEEDED', retryAfterSeconds:1});
    expect(await marks(f.registration.id)).toBe(0);
    clock.mockReturnValue(start + 60000);
    await shortCode(id, f.shortCode).expect(200);
    expect(await marks(f.registration.id)).toBe(1);
    expect(record).toHaveBeenCalledTimes(5);
  });

  it('shares five failures across concurrent QR and code requests', async () => {
    const f = await createQrFixture();
    const record = observe();
    const responses = await Promise.all(Array.from({length:10}, (_, i) =>
      i % 2 ? qr(f.event.id, 'invalid') : shortCode(f.event.id, wrong(f.shortCode))));
    expect(responses.map(r => r.status).sort()).toEqual([400,400,400,400,400,429,429,429,429,429]);
    expect(record).toHaveBeenCalledTimes(5);
    await qr(f.event.id, f.payload).expect(429);
    expect(await marks(f.registration.id)).toBe(0);
  });

  it('excludes authorization, closed-window and wrong-mode errors and permits manual online marking', async () => {
    const f = await createQrFixture();
    const future = await createQrFixture({future:true});
    const online = await prisma.event.findUniqueOrThrow({where:{id:eventId}});
    const admin = await createEffectiveAdmin(online.clubId, creatorId);
    const record = observe();
    await request(app.getHttpServer()).post('/events/' + f.event.id + '/attendance/qr')
      .set('Authorization','Bearer ' + studentToken).send({payload:'invalid'}).expect(403);
    await qr(future.event.id, 'invalid').expect(409);
    await finalize(f.event.id).expect(200);
    await shortCode(f.event.id, wrong(f.shortCode)).expect(409);
    const post = (method:string) => request(app.getHttpServer())
      .post('/events/' + eventId + '/attendance/' + method)
      .set('Authorization','Bearer ' + admin.token);
    await post('qr').send({payload:'invalid'}).expect(400);
    await post('short-code').send({shortCode:'bad'}).expect(400);
    expect(await marks(f.registration.id)).toBe(0);
    expect(await marks(future.registration.id)).toBe(0);
    expect(await marks(registrationId)).toBe(0);
    await post('manual').send({registrationId,present:true}).expect(200);
    expect(await marks(registrationId)).toBe(1);
    expect(record).not.toHaveBeenCalled();
  });

  it('preserves the first valid mark and failure budget across valid duplicates', async () => {
    const f = await createQrFixture();
    const id = f.event.id;
    const record = observe();
    for(let i=0;i<4;i++) await shortCode(id, wrong(f.shortCode)).expect(400);
    const first = await qr(id, f.payload).expect(200);
    const duplicate = await shortCode(id, f.shortCode).expect(200);
    expect(duplicate.body).toMatchObject({id:first.body.id,alreadyRecorded:true,method:'QR'});
    await qr(id,'bad').expect(400);
    await shortCode(id, wrong(f.shortCode)).expect(429);
    expect(record).toHaveBeenCalledTimes(5);
    expect(await marks(f.registration.id)).toBe(1);
  });

  it('counts one rejected request once after a retryable transaction conflict', async () => {
    const f = await createQrFixture();
    const record = observe();
    const time = jest.spyOn(lock,'getEventTransactionTime').mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('QA simulated transaction conflict',
        {code:'P2034', clientVersion:Prisma.prismaVersion.client}));
    await shortCode(f.event.id,wrong(f.shortCode)).expect(400);
    expect(time).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalledTimes(1);
    expect(await marks(f.registration.id)).toBe(0);
  });
});
});
