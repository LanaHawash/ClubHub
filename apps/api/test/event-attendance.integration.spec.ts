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

  let supervisorToken: string;
let unrelatedSupervisorToken: string;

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
      const supervisorFaculty = await prisma.faculty.create({
  data: {
    name: `S10 Supervisor Faculty ${suffix}`,
  },
});

async function createSupervisor(label: string) {
  const account = await prisma.account.create({
    data: {
      email: `s10-${label}-${suffix}@example.com`,
      role: 'SUPERVISOR',
      status: 'ACTIVE',
      passwordHash: 'integration-test-only',
    },
  });

  const profile = await prisma.supervisorProfile.create({
    data: {
      accountId: account.id,
      facultyId: supervisorFaculty.id,
      fullName: `Sprint 10 ${label}`,
    },
  });

  return {
    profile,
    token: await createAccessToken(
      account.id,
      'SUPERVISOR',
    ),
  };
}

const assignedSupervisor =
  await createSupervisor('assigned-supervisor');

const unrelatedSupervisor =
  await createSupervisor('unrelated-supervisor');

await prisma.club.update({
  where: {
    id: fixtures.event.clubId,
  },
  data: {
    supervisorId: assignedSupervisor.profile.id,
  },
});

supervisorToken = assignedSupervisor.token;
unrelatedSupervisorToken = unrelatedSupervisor.token;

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

  describe('Authentication', () => {
    it('rejects anonymous roster access', async () => {
      await request(app.getHttpServer())
        .get(`/events/${eventId}/attendance`)
        .expect(401);
    });

    it('rejects anonymous QR attendance', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/qr`)
        .send({ payload: 'invalid' })
        .expect(401);
    });

    it('rejects anonymous short-code attendance', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/short-code`)
        .send({ shortCode: 'ABCD2345' })
        .expect(401);
    });

    it('rejects anonymous manual attendance', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/manual`)
        .send({
          registrationId,
          present: true,
        })
        .expect(401);
    });

    it('rejects anonymous finalization', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/finalize`)
        .expect(401);
    });
  });

  describe('Authorization', () => {
    it('rejects ordinary student roster access', async () => {
      await request(app.getHttpServer())
        .get(`/events/${eventId}/attendance`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);
    });

    it('rejects ordinary student manual attendance', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/manual`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          registrationId,
          present: true,
        })
        .expect(403);
    });

    it('rejects ordinary student QR attendance', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/qr`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ payload: 'invalid' })
        .expect(403);
    });

    it('rejects ordinary student short-code attendance', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/short-code`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ shortCode: 'ABCD2345' })
        .expect(403);
    });

    it('rejects ordinary student finalization', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/finalize`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);
    });

    it('rejects deanship attendance recording', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/manual`)
        .set('Authorization', `Bearer ${deanshipToken}`)
        .send({
          registrationId,
          present: true,
        })
        .expect(403);
    });

    it('rejects deanship finalization', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/finalize`)
        .set('Authorization', `Bearer ${deanshipToken}`)
        .expect(403);
    });
  it('allows deanship read-only attendance roster access', async () => {
  const response = await request(app.getHttpServer())
    .get(`/events/${eventId}/attendance`)
    .set('Authorization', `Bearer ${deanshipToken}`)
    .expect(200);

  expect(response.body).toMatchObject({
    eventId,
    access: 'DEANSHIP',
    recordingOpen: false,
    canFinalize: false,
    summary: {
      totalConfirmed: 1,
      presentCount: 0,
      notRecordedCount: 1,
      absentCount: 0,
    },
  });

  expect(response.body.items).toHaveLength(1);

  expect(response.body.items[0]).toMatchObject({
    registrationId,
    attendanceStatus: 'NOT_RECORDED',
  });
});

it('does not expose private meeting links in the deanship attendance roster', async () => {
  const response = await request(app.getHttpServer())
    .get(`/events/${eventId}/attendance`)
    .set('Authorization', `Bearer ${deanshipToken}`)
    .expect(200);

  expect(response.text).not.toContain(
    'https://example.com/s10-private-meeting',
  );
});

it('rejects deanship QR attendance recording', async () => {
  await request(app.getHttpServer())
    .post(`/events/${eventId}/attendance/qr`)
    .set('Authorization', `Bearer ${deanshipToken}`)
    .send({ payload: 'invalid' })
    .expect(403);
});

it('rejects deanship short-code attendance recording', async () => {
  await request(app.getHttpServer())
    .post(`/events/${eventId}/attendance/short-code`)
    .set('Authorization', `Bearer ${deanshipToken}`)
    .send({ shortCode: 'ABCD2345' })
    .expect(403);
});

it('allows assigned supervisor read-only attendance access', async () => {
  const response = await request(app.getHttpServer())
    .get(`/events/${eventId}/attendance`)
    .set('Authorization', `Bearer ${supervisorToken}`)
    .expect(200);

  expect(response.body).toMatchObject({
    eventId,
    access: 'SUPERVISOR',
    recordingOpen: false,
    canFinalize: false,
    summary: {
      totalConfirmed: 1,
      presentCount: 0,
      notRecordedCount: 1,
      absentCount: 0,
    },
  });

  expect(response.body.items).toHaveLength(1);

  expect(response.body.items[0]).toMatchObject({
    registrationId,
    attendanceStatus: 'NOT_RECORDED',
  });

  expect(response.text).not.toContain(
    'https://example.com/s10-private-meeting',
  );
});

it('rejects unrelated supervisor attendance access', async () => {
  await request(app.getHttpServer())
    .get(`/events/${eventId}/attendance`)
    .set(
      'Authorization',
      `Bearer ${unrelatedSupervisorToken}`,
    )
    .expect(403);
});

it('rejects supervisor QR attendance recording', async () => {
  await request(app.getHttpServer())
    .post(`/events/${eventId}/attendance/qr`)
    .set('Authorization', `Bearer ${supervisorToken}`)
    .send({ payload: 'invalid' })
    .expect(403);
});

it('rejects supervisor short-code attendance recording', async () => {
  await request(app.getHttpServer())
    .post(`/events/${eventId}/attendance/short-code`)
    .set('Authorization', `Bearer ${supervisorToken}`)
    .send({ shortCode: 'ABCD2345' })
    .expect(403);
});

it('rejects supervisor manual attendance recording', async () => {
  await request(app.getHttpServer())
    .post(`/events/${eventId}/attendance/manual`)
    .set('Authorization', `Bearer ${supervisorToken}`)
    .send({
      registrationId,
      present: true,
    })
    .expect(403);
});

it('rejects supervisor attendance finalization', async () => {
  await request(app.getHttpServer())
    .post(`/events/${eventId}/attendance/finalize`)
    .set('Authorization', `Bearer ${supervisorToken}`)
    .expect(403);
});

});

  describe('Request validation', () => {
    it('rejects malformed event UUIDs', async () => {
      await request(app.getHttpServer())
        .get('/events/invalid-uuid/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(400);
    });

    it('rejects a missing QR payload', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/qr`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({})
        .expect(400);
    });

    it('rejects a missing short code', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/short-code`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({})
        .expect(400);
    });

    it('rejects invalid registration UUIDs', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/manual`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          registrationId: 'invalid',
          present: true,
        })
        .expect(400);
    });

    it('rejects invalid boolean attendance values', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/manual`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          registrationId,
          present: 'invalid',
        })
        .expect(400);
    });

    it('rejects unexpected request properties', async () => {
      await request(app.getHttpServer())
        .post(`/events/${eventId}/attendance/manual`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          registrationId,
          present: true,
          override: true,
        })
        .expect(400);
    });

    it('rejects unknown events', async () => {
      await request(app.getHttpServer())
        .get(`/events/${unknownId}/attendance`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(404);
    });
  });

  describe('Database integrity', () => {
    it('does not create attendance from rejected requests', async () => {
      const count = await prisma.attendance.count({
        where: {
          registrationId,
        },
      });

      expect(count).toBe(0);
    });

    it('does not finalize attendance from rejected requests', async () => {
      const event = await prisma.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },
      });

      expect(event.attendanceFinalizedAt).toBeNull();

      expect(
        event.attendanceFinalizationSnapshot,
      ).toBeNull();

      expect(event.certificatesIssuedAt).toBeNull();
    });
  });
describe('Successful administrator workflows', () => {
  let primaryToken: string;
  let collaboratorToken: string;
  let primaryAccountId: string;

  beforeAll(async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },
    });

   if (!event.createdByAccountId) {
  throw new Error('Test event creator is missing.');
}

const deanship = await prisma.account.findUniqueOrThrow({
  where: {
    id: event.createdByAccountId,
  },
});

    const primary = await createEffectiveAdmin(
      event.clubId,
      deanship.id,
    );

    primaryToken = primary.token;
    primaryAccountId = primary.account.id;

    const suffix = randomUUID().slice(0, 8);

    const collaboratorClub = await prisma.club.create({
      data: {
        name: `S10 Collaborator ${suffix}`,
        description: 'Attendance collaborator fixture.',
        classification: 'GENERAL',
        contactEmail: `s10-collaborator-${suffix}@example.com`,
      },
    });

    const collaborator = await createEffectiveAdmin(
      collaboratorClub.id,
      deanship.id,
    );

    collaboratorToken = collaborator.token;

    await prisma.eventClub.create({
      data: {
        eventId,
        clubId: collaboratorClub.id,
        status: 'ACCEPTED',
        acceptedRevision: event.revision,
        invitedByAccountId: primaryAccountId,
        respondedByAccountId: collaborator.account.id,
        respondedAt: new Date(),
      },
    });
  });

  const roster = (token: string) =>
    request(app.getHttpServer())
      .get(`/events/${eventId}/attendance`)
      .set('Authorization', `Bearer ${token}`);

  const manual = (token: string, present: boolean) =>
    request(app.getHttpServer())
      .post(`/events/${eventId}/attendance/manual`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        registrationId,
        present,
      });

  const finalize = (token: string) =>
    request(app.getHttpServer())
      .post(`/events/${eventId}/attendance/finalize`)
      .set('Authorization', `Bearer ${token}`);

  it('allows primary administrator roster access', async () => {
    const response = await roster(primaryToken)
      .expect(200);

    expect(response.body).toMatchObject({
      access: 'PRIMARY_ADMIN',
      recordingOpen: true,
      canFinalize: true,
    });
  });

  it('allows accepted collaborator roster access', async () => {
    const response = await roster(collaboratorToken)
      .expect(200);

    expect(response.body).toMatchObject({
      access: 'COLLABORATOR_ADMIN',
      recordingOpen: true,
      canFinalize: false,
    });
  });

  it('does not expose private meeting links', async () => {
    const response = await roster(primaryToken)
      .expect(200);

    expect(response.text).not.toContain(
      'https://example.com/s10-private-meeting',
    );
  });

  it('records manual attendance successfully', async () => {
    const response = await manual(primaryToken, true)
      .expect(200);

    expect(response.body).toMatchObject({
      registrationId,
      status: 'PRESENT',
      method: 'MANUAL',
      markedByAccountId: primaryAccountId,
      alreadyRecorded: false,
    });
  });

  it('preserves the original record on duplicate marking', async () => {
    const before = await prisma.attendance.findFirstOrThrow({
      where: { registrationId },
    });

    const response = await manual(primaryToken, true)
      .expect(200);

    expect(response.body.alreadyRecorded).toBe(true);

    const after = await prisma.attendance.findFirstOrThrow({
      where: { registrationId },
    });

    expect(after).toEqual(before);
  });

  it('allows a collaborator to correct online attendance', async () => {
    const response = await manual(collaboratorToken, false)
      .expect(200);

    expect(response.body.status).toBe('NOT_RECORDED');
  });

  it('allows attendance to be restored before finalization', async () => {
    const response = await manual(primaryToken, true)
      .expect(200);

    expect(response.body.status).toBe('PRESENT');
  });

  it('rejects QR recording for online events', async () => {
    await request(app.getHttpServer())
      .post(`/events/${eventId}/attendance/qr`)
      .set('Authorization', `Bearer ${primaryToken}`)
      .send({ payload: 'invalid' })
      .expect(400);
  });

  it('rejects short-code recording for online events', async () => {
    await request(app.getHttpServer())
      .post(`/events/${eventId}/attendance/short-code`)
      .set('Authorization', `Bearer ${primaryToken}`)
      .send({ shortCode: 'ABCD2345' })
      .expect(400);
  });

  it('rejects collaborator finalization', async () => {
    await finalize(collaboratorToken)
      .expect(403);
  });

  it('rejects finalization before event conclusion', async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: eventId },
    });

    await prisma.event.update({
      where: { id: eventId },
      data: {
        endsAt: new Date(Date.now() + 3_600_000),
      },
    });

    try {
      const response = await finalize(primaryToken)
        .expect(409);

      expect(response.body.code).toBe(
        'EVENT_NOT_CONCLUDED',
      );
    } finally {
      await prisma.event.update({
        where: { id: eventId },
        data: {
          endsAt: event.endsAt,
        },
      });
    }
  });

  it('allows primary administrator finalization', async () => {
    const response = await finalize(primaryToken)
      .expect(200);

    expect(response.body).toMatchObject({
      totalConfirmed: 1,
      presentCount: 1,
      absentCount: 0,
      alreadyFinalized: false,
      attendanceFinalizedByAccountId: primaryAccountId,
    });

    expect(response.body.attendanceFinalizedAt)
      .toBeTruthy();
  });

  it('persists the finalized participant snapshot', async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: eventId },
    });

    expect(event.attendanceFinalizationSnapshot)
      .toMatchObject({
        version: 1,
        eventRevision: event.revision,
        participants: [
          expect.objectContaining({
            registrationId,
            status: 'PRESENT',
            generation: 1,
          }),
        ],
      });
  });

  it('makes repeated finalization idempotent', async () => {
    const before = await prisma.event.findUniqueOrThrow({
      where: { id: eventId },
    });

    const response = await finalize(primaryToken)
      .expect(200);

    expect(response.body).toMatchObject({
      alreadyFinalized: true,
      totalConfirmed: 1,
      presentCount: 1,
      absentCount: 0,
    });

    expect(response.body.attendanceFinalizedAt)
      .toBe(before.attendanceFinalizedAt?.toISOString());
  });

  it('rejects attendance correction after finalization', async () => {
    await manual(primaryToken, false)
      .expect(409);
  });

  it('rejects collaborator recording after finalization', async () => {
    await manual(collaboratorToken, true)
      .expect(409);
  });

  it('returns a read-only finalized roster', async () => {
    const response = await roster(primaryToken)
      .expect(200);

    expect(response.body).toMatchObject({
      recordingOpen: false,
      canFinalize: false,

      summary: {
        totalConfirmed: 1,
        presentCount: 1,
        absentCount: 0,
        notRecordedCount: 0,
      },
    });

    expect(response.body.items[0]).toMatchObject({
      registrationId,
      attendanceStatus: 'PRESENT',
    });
  });

  it('allows staff to view finalized attendance without write permissions', async () => {
  const staff = [
    {
      token: supervisorToken,
      access: 'SUPERVISOR',
    },
    {
      token: deanshipToken,
      access: 'DEANSHIP',
    },
  ];

  for (const actor of staff) {
    const response = await roster(actor.token)
      .expect(200);

    expect(response.body).toMatchObject({
      access: actor.access,
      recordingOpen: false,
      canFinalize: false,
      summary: {
        totalConfirmed: 1,
        presentCount: 1,
        absentCount: 0,
        notRecordedCount: 0,
      },
    });

    expect(response.body.items[0]).toMatchObject({
      registrationId,
      attendanceStatus: 'PRESENT',
    });
  }
});

it('rejects unrelated supervisor access to finalized attendance', async () => {
  await roster(unrelatedSupervisorToken)
    .expect(403);
});

  it('preserves finalized attendance when live registration status changes', async () => {
    const before =
      await prisma.eventRegistration.findUniqueOrThrow({
        where: { id: registrationId },
      });

    await prisma.eventRegistration.update({
      where: { id: registrationId },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
      },
    });

    try {
      const response = await roster(primaryToken)
        .expect(200);

      expect(response.body.summary).toMatchObject({
        totalConfirmed: 1,
        presentCount: 1,
        absentCount: 0,
      });

      expect(response.body.items[0]).toMatchObject({
        registrationId,
        attendanceStatus: 'PRESENT',
      });
    } finally {
      await prisma.eventRegistration.update({
        where: { id: registrationId },
        data: {
          status: before.status,
          cancelledAt: before.cancelledAt,
        },
      });
    }
  });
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

  it('records valid protected QR attendance', async () => {
    const f = await createQrFixture();

    const response = await qr(
      f.event.id,
      f.payload,
    ).expect(200);

    expect(response.body).toMatchObject({
      registrationId: f.registration.id,
      status: 'PRESENT',
      method: 'QR',
      invitationId: f.invitation.id,
      alreadyRecorded: false,
    });
  });

  it('records valid short-code attendance', async () => {
    const f = await createQrFixture();

    const response = await shortCode(
      f.event.id,
      f.shortCode.toLowerCase(),
    ).expect(200);

    expect(response.body).toMatchObject({
      registrationId: f.registration.id,
      status: 'PRESENT',
      method: 'SHORT_CODE',
    });
  });

  it('preserves the original attendance across methods', async () => {
    const f = await createQrFixture();

    const first = await qr(
      f.event.id,
      f.payload,
    ).expect(200);

    const second = await shortCode(
      f.event.id,
      f.shortCode,
    ).expect(200);

    expect(second.body).toMatchObject({
      id: first.body.id,
      method: 'QR',
      markedAt: first.body.markedAt,
      alreadyRecorded: true,
    });
  });

  it('rejects credentials belonging to another event', async () => {
    const first = await createQrFixture();
    const second = await createQrFixture();

    await qr(
      second.event.id,
      first.payload,
    ).expect(400);
  });

  it('rejects revoked invitations', async () => {
    const f = await createQrFixture({
      revoked: true,
    });

    await qr(
      f.event.id,
      f.payload,
    ).expect(400);
  });

  it('rejects outdated invitation revisions', async () => {
    const f = await createQrFixture({
      outdatedRevision: true,
    });

    await qr(
      f.event.id,
      f.payload,
    ).expect(400);
  });

  it('rejects outdated registration generations', async () => {
    const f = await createQrFixture({
      outdatedGeneration: true,
    });

    await qr(
      f.event.id,
      f.payload,
    ).expect(400);
  });

  it('rejects attendance before event start', async () => {
    const f = await createQrFixture({
      future: true,
    });

    await qr(
      f.event.id,
      f.payload,
    ).expect(409);
  });

  it('rejects attendance for noncertificate events', async () => {
    const f = await createQrFixture({
      issuesCertificate: false,
    });

    await qr(
      f.event.id,
      f.payload,
    ).expect(409);
  });

  it('rejects manual attendance for in-person events', async () => {
    const f = await createQrFixture();

    await request(app.getHttpServer())
      .post(`/events/${f.event.id}/attendance/manual`)
      .set('Authorization', `Bearer ${primaryToken}`)
      .send({
        registrationId: f.registration.id,
        present: true,
      })
      .expect(400);
  });

  it('records confirmed organizer attendance', async () => {
    const f = await createQrFixture({
      organizer: true,
    });

    const response = await qr(
      f.event.id,
      f.payload,
    ).expect(200);

    expect(response.body).toMatchObject({
      participationType: 'ORGANIZER',
      status: 'PRESENT',
    });
  });

  it('prevents duplicate records from concurrent QR scans', async () => {
    const f = await createQrFixture();

    const results = await Promise.all([
      qr(f.event.id, f.payload).expect(200),
      qr(f.event.id, f.payload).expect(200),
      qr(f.event.id, f.payload).expect(200),
    ]);

    const ids = new Set(
      results.map(result => result.body.id),
    );

    expect(ids.size).toBe(1);

    expect(
      results.filter(
        result => !result.body.alreadyRecorded,
      ),
    ).toHaveLength(1);

    expect(
      await prisma.attendance.count({
        where: {
          registrationId: f.registration.id,
        },
      }),
    ).toBe(1);
  });

  it('blocks repeated invalid short-code attempts', async () => {
    const f = await createQrFixture();

    const invalidCode =
      f.shortCode === 'ABCD2345'
        ? 'ABCD2346'
        : 'ABCD2345';

    for (let i = 0; i < 5; i++) {
      await shortCode(
        f.event.id,
        invalidCode,
      ).expect(400);
    }

    await shortCode(
      f.event.id,
      invalidCode,
    ).expect(429);
  });

  it('finalizes an unrecorded participant as absent', async () => {
    const f = await createQrFixture();

    const response =
      await request(app.getHttpServer())
        .post(`/events/${f.event.id}/attendance/finalize`)
        .set('Authorization', `Bearer ${primaryToken}`)
        .expect(200);

    expect(response.body).toMatchObject({
      totalConfirmed: 1,
      presentCount: 0,
      absentCount: 1,
    });

    const event = await prisma.event.findUniqueOrThrow({
      where: { id: f.event.id },
    });

    expect(event.attendanceFinalizationSnapshot)
      .toMatchObject({
        participants: [
          expect.objectContaining({
            registrationId: f.registration.id,
            attendanceId: null,
            status: 'ABSENT',
          }),
        ],
      });

    expect(
      await prisma.attendance.count({
        where: {
          registrationId: f.registration.id,
        },
      }),
    ).toBe(0);
  });

  it('rejects QR recording after finalization', async () => {
    const f = await createQrFixture();

    await request(app.getHttpServer())
      .post(`/events/${f.event.id}/attendance/finalize`)
      .set('Authorization', `Bearer ${primaryToken}`)
      .expect(200);

    await qr(
      f.event.id,
      f.payload,
    ).expect(409);
  });
});

});