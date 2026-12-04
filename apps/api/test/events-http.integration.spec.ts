import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';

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

import {
  randomUUID,
} from 'crypto';

describe('Sprint 8 - Event HTTP security', () => {
  let app: INestApplication;

  let prisma: PrismaService;

  const unknownId = randomUUID();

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
      moduleRef.createNestApplication();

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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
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

      for (const event of response.body) {
        expect(event.status)
          .toBe('PUBLISHED');

        expect(event)
          .not.toHaveProperty('meetingLink');

        expect(event)
          .not.toHaveProperty('approvals');

        expect(event)
          .not.toHaveProperty('createdByAccountId');

        expect(event)
          .not.toHaveProperty('legacyReviewNote');

        expect(event.seatsLeft)
          .toBeNull();
      }
    });

    it('returns 404 for an unpublished event through the public route', async () => {
      const draft =
        await prisma.event.findFirst({
          where: {
            status: 'DRAFT',
          },

          select: {
            id: true,
          },
        });

      // The unknown UUID also verifies the
      // public route when no draft fixture exists.

      await request(app.getHttpServer())
        .get(`/events/${draft?.id ?? unknownId}`)
        .expect(404);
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
});