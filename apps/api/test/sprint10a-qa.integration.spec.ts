import * as retry from '../src/shared/events/event-transaction-retry';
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

  it('limits twelve concurrent failures and isolates administrators and events', async () => {
    const f = await createQrFixture();
    const other = await createQrFixture();
    const eventId = f.event.id;
    const club = await prisma.club.create({data: {
      name: 'QA ' + randomUUID(), description: 'QA collaborator',
      classification: 'GENERAL', contactEmail: randomUUID() + '@example.com',
    }});
    const admin = await createEffectiveAdmin(club.id, creatorId);
    await prisma.eventClub.create({data: {
      eventId, clubId: club.id, status: 'ACCEPTED', acceptedRevision: f.event.revision,
      invitedByAccountId: primaryAccountId, respondedByAccountId: admin.account.id,
      respondedAt: new Date(),
    }});
    const responses = await Promise.all(Array.from({length: 12},
      () => shortCode(eventId, wrong(f.shortCode))));
    const blocked = await shortCode(eventId, f.shortCode);
    expect(await marks(f.registration.id)).toBe(0);
    await shortCode(other.event.id, other.shortCode).expect(200);
    await request(app.getHttpServer()).post('/events/' + eventId + '/attendance/short-code')
      .set('Authorization', 'Bearer ' + admin.token).send({shortCode: f.shortCode}).expect(200);
    expect(blocked.status).toBe(429);
    expect(responses.map(r => r.status).sort()).toEqual([
      400,400,400,400,400,429,429,429,429,429,429,429,
    ]);
  });

  it('enforces five even when rollback completion notification is delayed', async () => {
    const f = await createQrFixture();
    const invalid = () => shortCode(f.event.id, wrong(f.shortCode));
    for (let i = 0; i < 4; i++) await invalid().expect(400);
    let signal!: () => void;
    let resume!: () => void;
    const rolledBack = new Promise<void>(resolve => { signal = resolve; });
    const gate = new Promise<void>(resolve => { resume = resolve; });
    const original = retry.withEventTransactionRetry;
    // Preserve real DB operations and errors. Delay only delivery to the outer catch.
    jest.spyOn(retry, 'withEventTransactionRetry').mockImplementationOnce(async operation => {
      try { return await original(operation); }
      catch (error) { signal(); await gate; throw error; }
    });
    const fifth = invalid().then(r => r);
    await rolledBack;
    const sixth = await Promise.resolve(invalid()).finally(resume);
    expect((await fifth).status).toBe(400);
    expect(await marks(f.registration.id)).toBe(0);
    await invalid().expect(429);
    expect(sixth.status).toBe(429);
  });

  for (const mode of ['exact', 'calendar', 'start']) {
    for (const offset of [-1, 0, 1]) {
      it(mode + ' conclusion offset ' + offset + 'ms', async () => {
        const f = await createQrFixture();
        const startsAt = new Date('2026-01-10T08:00:00Z');
        const endsAt = mode === 'exact' ? new Date('2026-01-10T10:00:00Z') : null;
        const endDate = mode === 'start' ? null : new Date('2026-01-11T00:00:00Z');
        const boundary = endsAt ?? (endDate ? new Date('2026-01-11T22:00:00Z') : startsAt);
        const id = f.event.id;
        await prisma.event.update({where: {id}, data: {
          startsAt, endsAt, endDate, startDate: getLocalBoardDate(startsAt),
          publishedAt: new Date('2026-01-01T00:00:00Z'),
          registrationDeadlineAt: new Date('2026-01-09T00:00:00Z'),
        }});
        const now = new Date(boundary.getTime() + offset);
        jest.spyOn(lock, 'getEventTransactionTime').mockResolvedValue(now);
        const result = await finalize(id);
        const saved = await prisma.event.findUniqueOrThrow({where: {id}});
        expect(result.status).toBe(offset < 0 ? 409 : 200);
        expect(saved.attendanceFinalizedAt).toEqual(offset < 0 ? null : now);
        if (offset < 0) expect(result.body.code).toBe('EVENT_NOT_CONCLUDED');
        else expect(result.body.absentCount).toBe(1);
      });
    }
  }

  it('serializes post-end check-in against finalization and freezes the winner', async () => {
    const f = await createQrFixture();
    const id = f.event.id;
    const [mark, close] = await Promise.all([shortCode(id, f.shortCode), finalize(id)]);
    expect(close.status).toBe(200);
    expect([200,409]).toContain(mark.status);
    const present = Number(mark.status === 200);
    expect(close.body.presentCount).toBe(present);
    await shortCode(id, f.shortCode).expect(409);
    await qr(id, f.payload).expect(409);
    expect(await marks(f.registration.id)).toBe(present);
    const saved = await prisma.event.findUniqueOrThrow({where: {id}});
    expect(saved.attendanceFinalizationSnapshot).toMatchObject({participants: [{
      registrationId: f.registration.id, generation: f.registration.generation,
      attendanceId: present ? mark.body.id : null, status: present ? 'PRESENT' : 'ABSENT',
    }]});
  });
});
});

