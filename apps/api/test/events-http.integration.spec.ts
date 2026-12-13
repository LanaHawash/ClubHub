import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';

import { ConfigService } from '@nestjs/config';

import {
  Test,
} from '@nestjs/testing';

import request from 'supertest';

import {
  AppModule,
} from '../src/app.module';

import {
  PrismaService,
} from '../src/shared/prisma/prisma.service';

import { getLocalBoardDate } from '../src/shared/membership/board-term';

import {
  randomUUID,
} from 'crypto';

import { trackTestDatabaseResource } from './helpers/test-database-resource';

describe('Sprint 8 - Event HTTP security', () => {
  let app: INestApplication;

  let prisma: PrismaService;

  const unknownId = randomUUID();
  async function createAccessToken(
  accountId: string,

  role: string,

  purpose = 'access',
): Promise<string> {
  const config =
    app.get(ConfigService);

  const jwt =
    new JwtService();

  return jwt.signAsync(
    {
      sub: accountId,

      role,

      purpose,
    },

    {
      secret:
        config.getOrThrow<string>(
          'JWT_ACCESS_SECRET',
        ),

      expiresIn: '5m',
    },
  );
}

  const fixture = {
    ownerEmail: 'event-http-owner@example.com',
    outsiderEmail: 'event-http-outsider@example.com',
    deanshipEmail: 'event-http-deanship@example.com',
    meetingLink: 'https://example.com/private-event-http-meeting',
    attemptReference: 'event-http-provider-attempt',
    attemptKey: 'event-http-attempt-key',
    payloadDigest: 'a'.repeat(64),
  };
  let eventId: string;
  let draftId: string;
  let registrationId: string;
  let paymentId: string;
  let attemptId: string;

  function getActiveStudentAccount() {
    return prisma.account.findUniqueOrThrow({ where: { email: fixture.ownerEmail } });
  }

  function getUnrelatedStudentAccount() {
    return prisma.account.findUniqueOrThrow({ where: { email: fixture.outsiderEmail } });
  }

  function getActiveDeanshipAccount() {
    return prisma.account.findUniqueOrThrow({ where: { email: fixture.deanshipEmail } });
  }

  function getAttendeeWithOwner() {
    return prisma.eventRegistration.findUniqueOrThrow({
      where: { id: registrationId },
      include: { account: true },
    });
  }

  async function createFixtures() {
    const now = new Date();
    const day = 86_400_000;
    const startsAt = new Date(now.getTime() + 7 * day);
    const registrationDeadlineAt = new Date(startsAt.getTime() - day);

    await prisma.$transaction(async tx => {
      const faculty = await tx.faculty.create({ data: { name: 'HTTP Fixture Faculty' } });
      const major = await tx.major.create({ data: { facultyId: faculty.id, name: 'HTTP Fixture Major' } });
      const createStudent = (email: string, universityId: string, fullName: string) =>
        tx.account.create({
          data: {
            email, role: 'STUDENT', status: 'ACTIVE', passwordHash: 'integration-test-only',
            universityStudent: { create: { email, universityId, fullName, majorId: major.id } },
          },
        });

      const owner = await createStudent(fixture.ownerEmail, 'HTTP-OWNER', 'HTTP Fixture Attendee');
      await createStudent(fixture.outsiderEmail, 'HTTP-OUTSIDER', 'HTTP Fixture Unrelated Student');
      const deanship = await tx.account.create({
        data: {
          email: fixture.deanshipEmail, role: 'DEANSHIP', status: 'ACTIVE', passwordHash: 'integration-test-only',
        },
      });
      const club = await tx.club.create({
        data: {
          name: 'HTTP Fixture Club', description: 'Primary organizing club for event HTTP tests.',
          classification: 'GENERAL', contactEmail: 'event-http-club@example.com',
        },
      });
      const event = await tx.event.create({
        data: {
          clubId: club.id, createdByAccountId: deanship.id, status: 'PUBLISHED', publishedAt: now,
          approvalRound: 1, submittedAt: now, title: 'HTTP Fixture Published Workshop',
          description: 'Published event with private data for the HTTP integration suite.',
          category: 'WORKSHOP', startsAt, startDate: getLocalBoardDate(startsAt), deliveryMode: 'ONLINE', location: 'Online platform',
          meetingLink: fixture.meetingLink, registrationOpen: true, registrationDeadlineAt, capacity: 4,
          isFree: false, memberFee: '10.00', nonMemberFee: '20.00', legacyReviewNote: 'Private fixture note',
          approvals: { create: {
            round: 1, revision: 1, reviewerKey: 'DEANSHIP', reviewerType: 'DEANSHIP',
            reviewerAccountId: deanship.id, coveredClubIds: [club.id], proposalSnapshot: { capacity: 4 },
            status: 'APPROVED', decidedAt: now,
          } },
        },
      });
      const draft = await tx.event.create({
        data: {
          clubId: club.id, createdByAccountId: deanship.id, status: 'DRAFT', category: 'WORKSHOP',
          title: 'HTTP Fixture Draft Workshop', description: 'Draft event for public visibility tests.',
          startsAt, startDate: getLocalBoardDate(startsAt), deliveryMode: 'IN_PERSON', location: 'Draft venue',
        },
      });
      const registration = await tx.eventRegistration.create({
        data: {
          eventId: event.id, accountId: owner.id, status: 'CONFIRMED', paymentStatus: 'PAID',
          quotedTier: 'NON_MEMBER', amountDue: '20.00', confirmedAt: now, registeredRevision: 1,
          paymentDeadlineAt: registrationDeadlineAt, eligibilitySnapshot: { eligible: true },
        },
      });
      await tx.eventInvitation.create({
        data: { eventId: event.id, registrationId: registration.id, generation: 1, revision: 1, kind: 'ONLINE' },
      });
      const payment = await tx.payment.create({
        data: {
          eventRegistrationId: registration.id, eventRegistrationGeneration: 1,
          method: 'ONLINE', provider: 'SIMULATED', status: 'CONFIRMED', amount: '20.00', confirmedAt: now,
        },
      });
      const attempt = await tx.paymentAttempt.create({
        data: {
          paymentId: payment.id, provider: 'SIMULATED', status: 'SUCCEEDED',
          providerAttemptRef: fixture.attemptReference, idempotencyKey: fixture.attemptKey,
          providerPayloadDigest: fixture.payloadDigest, nominalDeadlineAt: registrationDeadlineAt,
          processingGraceEndsAt: registrationDeadlineAt, initiatedAt: now,
          resolvedAt: now, providerEventAt: now, receivedAt: now,
        },
      });

      eventId = event.id;
      draftId = draft.id;
      registrationId = registration.id;
      paymentId = payment.id;
      attemptId = attempt.id;
    });
  }

  beforeAll(async () => {
    const databaseUrl =
      process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL is required.',
      );
    }

    const parsed =
      new URL(databaseUrl);

    if (
      !['localhost', '127.0.0.1']
        .includes(parsed.hostname) ||

      parsed.port !== '5433' ||

      parsed.pathname !== '/clubhub_test'
    ) {
      throw new Error(
        'HTTP integration tests require the isolated clubhub_test database.',
      );
    }

    const moduleRef =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app =
      trackTestDatabaseResource(moduleRef.createNestApplication(), application => application.close());

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,

        forbidNonWhitelisted: true,

        transform: true,
      }),
    );

    await app.init();

    prisma =
      app.get(PrismaService);

    await createFixtures();
  });


  describe('Public event routes', () => {
    it('allows anonymous access to the event list', async () => {
      const response =
        await request(app.getHttpServer())
          .get('/events')
          .expect(200);

      expect(
        Array.isArray(response.body),
      ).toBe(true);
    });

    it('rejects an invalid public period', async () => {
      await request(app.getHttpServer())
        .get('/events')
        .query({
          period: 'invalid-period',
        })
        .expect(400);
    });

    it('rejects invalid pagination', async () => {
      await request(app.getHttpServer())
        .get('/events')
        .query({
          page: 0,

          limit: 101,
        })
        .expect(400);
    });

    it('rejects pagination without a limit', async () => {
      await request(app.getHttpServer())
        .get('/events')
        .query({
          page: 1,
        })
        .expect(400);
    });

    it('rejects impossible calendar dates', async () => {
      await request(app.getHttpServer())
        .get('/events')
        .query({
          from: '2026-02-30',
        })
        .expect(400);
    });

    it('rejects unsupported query properties', async () => {
      await request(app.getHttpServer())
        .get('/events')
        .query({
          includeMeetingLink: true,
        })
        .expect(400);
    });

    it('rejects malformed event UUIDs', async () => {
      await request(app.getHttpServer())
        .get('/events/not-a-uuid')
        .expect(400);
    });

    it('returns 404 for an unknown event', async () => {
      await request(app.getHttpServer())
        .get(`/events/${unknownId}`)
        .expect(404);
    });

   it('does not expose private fields through public event lists', async () => {
  const response =
    await request(app.getHttpServer())
      .get('/events')
      .expect(200);

  expect(Array.isArray(response.body))
    .toBe(true);

  expect(response.body.length)
    .toBeGreaterThan(0);

  expect(response.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: eventId })]));
  expect(response.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: draftId })]));
  expect(response.text).not.toContain(fixture.meetingLink);

  const storedEvents =
    await prisma.event.findMany({
      where: {
        id: {
          in: response.body.map(
            (event: { id: string }) => event.id
          ),
        },
      },

      select: {
        id: true,

        capacity: true,

        _count: {
          select: {
            registrations: {
              where: {
                participationType: 'ATTENDEE',

                status: 'CONFIRMED',
              },
            },
          },
        },
      },
    });

  const storedEventsById =
    new Map(
      storedEvents.map(
        event => [event.id, event],
      ),
    );

  for (const event of response.body) {
    expect(event.status)
      .toBe('PUBLISHED');

    for (const property of [
      'meetingLink',
      'approvals',
      'createdByAccountId',
      'legacyReviewNote',
      'eligibilitySnapshot',
      'registrations',
      'payments',
      'invitations',
      'organizerClubIds',
      '_count',
      'registrationFrozenAt',
    ]) {
      expect(event)
        .not.toHaveProperty(property);
    }

    const stored =
      storedEventsById.get(event.id);

    expect(stored).toBeDefined();

    const confirmedAttendeeCount =
      stored!._count.registrations;

    const remainingSeats =
      stored!.capacity === null
        ? null
        : Math.max(
            0,

            stored!.capacity -
              confirmedAttendeeCount,
          );

    expect(event.capacity)
      .toBe(stored!.capacity);

    expect(event.confirmedAttendeeCount)
      .toBe(confirmedAttendeeCount);

    expect(event.remainingSeats)
      .toBe(remainingSeats);

    expect(event.seatsLeft)
      .toBe(remainingSeats);
  }
});

    it('returns 404 for an unpublished event through the public route', async () => {
      await expect(prisma.event.findUniqueOrThrow({ where: { id: draftId } }))
        .resolves.toMatchObject({ status: 'DRAFT' });
      await request(app.getHttpServer())
        .get(`/events/${draftId}`)
        .expect(404);
    });

    it('rejects malformed event availability UUIDs', async () => {
  await request(app.getHttpServer())
    .get('/events/not-a-uuid/availability')
    .expect(400);
});

it('returns 404 for unknown event availability', async () => {
  await request(app.getHttpServer())
    .get(`/events/${unknownId}/availability`)
    .expect(404);
});

it('allows anonymous availability retrieval without exposing private participant data', async () => {
  const list =
    await request(app.getHttpServer())
      .get('/events')
      .expect(200);

  expect(list.body.length)
    .toBeGreaterThan(0);

  const event = list.body.find((item: { id: string }) => item.id === eventId);
  expect(event).toBeDefined();

  const response =
    await request(app.getHttpServer())
      .get(`/events/${event.id}/availability`)
      .expect(200);

  expect(
    Object.keys(response.body).sort(),
  ).toEqual([
    'capacity',
    'confirmedAttendeeCount',
    'remainingSeats',
    'registrationState',
    'frozen',
    'cutoffAt',
  ].sort());

  expect(response.body.capacity)
    .toBe(event.capacity);

  expect(response.body.confirmedAttendeeCount)
    .toBe(event.confirmedAttendeeCount);

  expect(response.body.remainingSeats)
    .toBe(event.remainingSeats);
});

  });

  describe('Sprint 9D - Authenticated event payment security', () => {
  it('allows an active student to retrieve their own event payment history', async () => {
    const registration =
      await getAttendeeWithOwner();

    const token =
      await createAccessToken(
        registration.accountId,
        'STUDENT',
      );

    const response =
      await request(app.getHttpServer())
        .get(
          `/event-registrations/${registration.id}/payments`,
        )
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .expect(200);

    expect(
      Array.isArray(response.body.payments),
    ).toBe(true);

    expect(response.body.payments).toEqual([
      expect.objectContaining({ id: paymentId, attempts: [expect.objectContaining({ id: attemptId })] }),
    ]);
    for (const value of [fixture.attemptReference, fixture.attemptKey, fixture.payloadDigest]) {
      expect(response.text).not.toContain(value);
    }
    for (const payment of response.body.payments) {
      expect(payment)
        .not.toHaveProperty('providerPayloadDigest');

      expect(payment)
        .not.toHaveProperty('idempotencyKey');

      for (const attempt of payment.attempts ?? []) {
        expect(attempt)
          .not.toHaveProperty('providerPayloadDigest');

        expect(attempt)
          .not.toHaveProperty('idempotencyKey');

        expect(attempt)
          .not.toHaveProperty('providerAttemptRef');
      }
    }
  });

  it('rejects payment history access by another student', async () => {
    const registration =
      await getAttendeeWithOwner();

    const outsider = await getUnrelatedStudentAccount();

    const token =
      await createAccessToken(
        outsider.id,
        'STUDENT',
      );

    await request(app.getHttpServer())
      .get(
        `/event-registrations/${registration.id}/payments`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .expect(404);
  });

  it.each([
    'cash',
    'online',
  ])(
    'rejects %s payment initiation for another student registration',

    async method => {
      const registration =
        await getAttendeeWithOwner();

      const outsider = await getUnrelatedStudentAccount();

      const token =
        await createAccessToken(
          outsider.id,
          'STUDENT',
        );

      const before =
        await prisma.payment.count({
          where: {
            eventRegistrationId:
              registration.id,
          },
        });

      await request(app.getHttpServer())
        .post(
          `/event-registrations/${registration.id}/payments/${method}`,
        )
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .send({})
        .expect(404);

      expect(
        await prisma.payment.count({
          where: {
            eventRegistrationId:
              registration.id,
          },
        }),
      ).toBe(before);
    },
  );

  it.each([
    ['cash', { amount: '0.01' }],

    ['online', { amount: '0.01' }],

    ['cash', { currency: 'USD' }],

    ['online', { currency: 'USD' }],

    ['cash', { accountId: unknownId }],

    ['online', { accountId: unknownId }],

    ['cash', { status: 'CONFIRMED' }],

    ['online', { status: 'CONFIRMED' }],

    ['cash', { paymentStatus: 'PAID' }],

    ['online', { paymentStatus: 'PAID' }],
  ] as const)(
    'rejects manipulated %s payment request body %j',

    async (method, body) => {
      const registration =
        await getAttendeeWithOwner();

      const token =
        await createAccessToken(
          registration.accountId,
          'STUDENT',
        );

      const before =
        await prisma.payment.count({
          where: {
            eventRegistrationId:
              registration.id,
          },
        });

      await request(app.getHttpServer())
        .post(
          `/event-registrations/${registration.id}/payments/${method}`,
        )
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .send(body)
        .expect(400);

      expect(
        await prisma.payment.count({
          where: {
            eventRegistrationId:
              registration.id,
          },
        }),
      ).toBe(before);
    },
  );

  it.each([
    ['get', '/event-registrations/not-a-uuid/payments'],

    ['post', '/event-registrations/not-a-uuid/payments/cash'],

    ['post', '/event-registrations/not-a-uuid/payments/online'],

    ['get', '/events/not-a-uuid/payments/cash'],

    [
      'post',
      `/events/${unknownId}/payments/not-a-uuid/confirm-cash`,
    ],
  ] as const)(
    'rejects malformed authenticated payment route %s %s',

    async (method, path) => {
      const student =
        await getActiveStudentAccount();

      const token =
        await createAccessToken(
          student.id,
          'STUDENT',
        );

      const response =
        request(app.getHttpServer())
          [method](path)
          .set(
            'Authorization',
            `Bearer ${token}`,
          );

      if (method === 'post') {
        response.send({});
      }

      await response.expect(400);
    },
  );

  it('rejects a signed token with an incorrect purpose', async () => {
    const student =
      await getActiveStudentAccount();

    const token =
      await createAccessToken(
        student.id,
        'STUDENT',
        'refresh',
      );

    await request(app.getHttpServer())
      .get(
        `/event-registrations/${unknownId}/payments`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .expect(401);
  });

  it('rejects a validly signed access token belonging to a nonexistent account', async () => {
    const token =
      await createAccessToken(
        randomUUID(),
        'STUDENT',
      );

    await request(app.getHttpServer())
      .get(
        `/event-registrations/${unknownId}/payments`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .expect(401);
  });

it('rejects a Deanship account attempting to confirm event cash payment', async () => {
  const deanship =
    await getActiveDeanshipAccount();

  const token =
    await createAccessToken(
      deanship.id,
      'DEANSHIP',
    );

  await request(app.getHttpServer())
    .post(
      `/events/${unknownId}/payments/${unknownId}/confirm-cash`,
    )
    .set(
      'Authorization',
      `Bearer ${token}`,
    )
    .send({})
    .expect(403);
});

it('uses the database role instead of a manipulated JWT role', async () => {
  const deanship =
    await getActiveDeanshipAccount();

  const token =
    await createAccessToken(
      deanship.id,

      // Intentionally different from
      // the actual database role.
      'STUDENT',
    );

  await request(app.getHttpServer())
    .post(
      `/events/${unknownId}/payments/${unknownId}/confirm-cash`,
    )
    .set(
      'Authorization',
      `Bearer ${token}`,
    )
    .send({})
    .expect(403);
});

it('rejects cash confirmation requests containing client-controlled financial fields', async () => {
  const student =
    await getActiveStudentAccount();

  const token =
    await createAccessToken(
      student.id,
      'STUDENT',
    );

  await request(app.getHttpServer())
    .post(
      `/events/${unknownId}/payments/${unknownId}/confirm-cash`,
    )
    .set(
      'Authorization',
      `Bearer ${token}`,
    )
    .send({
      amount: '0.01',

      confirmedByAccountId:
        student.id,

      status: 'CONFIRMED',
    })
    .expect(400);
});

it('rejects an unrelated active student attempting to access event cash collection records', async () => {
  const registration =
    await getAttendeeWithOwner();

  const event =
    await prisma.event.findUniqueOrThrow({
      where: {
        id: registration.eventId,
      },
    });

  const outsider = await getUnrelatedStudentAccount();

  expect(await prisma.clubAdminAssignment.count({
    where: { clubId: event.clubId, accountId: outsider.id },
  })).toBe(0);

  const primaryClubMembership =
    await prisma.membership.findFirst({
      where: {
        clubId: event.clubId,

        studentId:
          outsider.universityStudentId!,
      },
    });

  expect(primaryClubMembership)
    .toBeNull();

  const token =
    await createAccessToken(
      outsider.id,
      'STUDENT',
    );

  await request(app.getHttpServer())
    .get(
      `/events/${event.id}/payments/cash`,
    )
    .set(
      'Authorization',
      `Bearer ${token}`,
    )
    .expect(403);
});


it('rejects a previously issued access token after the student account is disabled', async () => {
  const student =
    await getActiveStudentAccount();

  const token =
    await createAccessToken(
      student.id,
      'STUDENT',
    );

  try {
    await prisma.account.update({
      where: {
        id: student.id,
      },

      data: {
        status: 'DISABLED',
      },
    });

    await request(app.getHttpServer())
      .post(
        `/event-registrations/${unknownId}/payments/online`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .send({})
      .expect(401);

    await request(app.getHttpServer())
      .post(
        `/event-registrations/${unknownId}/payments/cash`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .send({})
      .expect(401);
  } finally {
    await prisma.account.update({
      where: {
        id: student.id,
      },

      data: {
        status: student.status,
      },
    });
  }
});

});

  describe('Authentication boundaries', () => {
    it.each([
      ['get', `/events/${unknownId}/manage`],

      ['get', `/events/${unknownId}/clubs`],

      ['get', `/events/${unknownId}/approvals`],

      ['get', `/events/${unknownId}/eligibility/me`],

      ['get', '/approvals/pending'],

      ['get', '/approvals/history'],

      ['get', `/clubs/${unknownId}/events/manage`],

      ['get', `/clubs/${unknownId}/event-invitations`],

      ['post', '/events'],

      ['put', `/events/${unknownId}`],

      ['delete', `/events/${unknownId}`],

      ['post', `/events/${unknownId}/clubs`],

      ['delete', `/events/${unknownId}/clubs/${unknownId}`],

      ['patch', `/events/${unknownId}/clubs/${unknownId}/accept`],

      ['patch', `/events/${unknownId}/clubs/${unknownId}/decline`],

      ['patch', `/events/${unknownId}/submit`],

      ['patch', `/events/${unknownId}/approve`],

      ['patch', `/events/${unknownId}/reject`],

      ['patch', `/events/${unknownId}/meeting-link`],

      ['post', `/clubs/${unknownId}/event-images/upload`],
      ['post', `/events/${unknownId}/registrations`],

      ['get', '/students/me/registrations'],

      ['get', `/event-registrations/${unknownId}`],

      ['get', `/events/${unknownId}/registrations`],

      ['get', `/events/${unknownId}/registrations/export`],
      ['post', `/event-registrations/${unknownId}/payments/cash`],

      ['get', `/event-registrations/${unknownId}/payments`],

      ['get', `/events/${unknownId}/payments/cash`],

      ['post', `/events/${unknownId}/payments/${unknownId}/confirm-cash`],
      ['post', `/event-registrations/${unknownId}/payments/online`],
    ] as const)(
      'requires authentication for %s %s',

      async (method, path) => {
        await request(app.getHttpServer())
          [method](path)
          .expect(401);
      },
    );

    it('rejects an invalid access token', async () => {
      await request(app.getHttpServer())
        .get('/approvals/pending')
        .set(
          'Authorization',

          'Bearer invalid-access-token',
        )
        .expect(401);
    });
  });

  describe('Sprint 9J - Staff management and revision discovery', () => {
  const pendingPath =
    '/event-revisions/me/pending-decisions';

  it('requires authentication for pending material revision decisions', async () => {
    await request(app.getHttpServer())
      .get(pendingPath)
      .expect(401);
  });

  it('returns an empty revision queue for an unrelated student', async () => {
    const account =
      await getUnrelatedStudentAccount();

    const token =
      await createAccessToken(
        account.id,
        'STUDENT',
      );

    const response =
      await request(app.getHttpServer())
        .get(pendingPath)
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .expect(200);

    expect(response.body).toEqual({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
    });
  });

  it('allows Deanship to access the pending revision queue', async () => {
    const account =
      await getActiveDeanshipAccount();

    const token =
      await createAccessToken(
        account.id,
        'DEANSHIP',
      );

    const response =
      await request(app.getHttpServer())
        .get(pendingPath)
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .expect(200);

    expect(
      Array.isArray(response.body.items),
    ).toBe(true);

    expect(response.body.total)
      .toBeGreaterThanOrEqual(0);
  });

  it.each([
    { page: 0 },
    { limit: 101 },
    { page: -1 },
    { limit: 0 },
    { page: 'invalid' },
    { accountId: unknownId },
  ])(
    'rejects invalid revision queue query %j',

    async query => {
      const account =
        await getActiveDeanshipAccount();

      const token =
        await createAccessToken(
          account.id,
          'DEANSHIP',
        );

      await request(app.getHttpServer())
        .get(pendingPath)
        .query(query)
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .expect(400);
    },
  );

  it('allows Deanship to discover published club events without exposing drafts', async () => {
    const account =
      await getActiveDeanshipAccount();

    const event =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },
      });

    const token =
      await createAccessToken(
        account.id,
        'DEANSHIP',
      );

    const response =
      await request(app.getHttpServer())
        .get(
          `/clubs/${event.clubId}/events/manage`,
        )
        .set(
          'Authorization',
          `Bearer ${token}`,
        )
        .expect(200);

    expect(response.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: eventId,
          managementRole: 'DEANSHIP',
        }),
      ]),
    );

    expect(response.body.items).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: draftId,
        }),
      ]),
    );
  });

  it('does not grant unrelated students club event management access', async () => {
    const account =
      await getUnrelatedStudentAccount();

    const event =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },
      });

    const token =
      await createAccessToken(
        account.id,
        'STUDENT',
      );

    await request(app.getHttpServer())
      .get(
        `/clubs/${event.clubId}/events/manage`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .expect(403);
  });

  it('does not grant Deanship access to student administrator invitation routes', async () => {
    const account =
      await getActiveDeanshipAccount();

    const event =
      await prisma.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },
      });

    const token =
      await createAccessToken(
        account.id,
        'DEANSHIP',
      );

    await request(app.getHttpServer())
      .get(
        `/clubs/${event.clubId}/event-invitations`,
      )
      .set(
        'Authorization',
        `Bearer ${token}`,
      )
      .expect(403);
  });
});

});