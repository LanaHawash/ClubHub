import { randomUUID } from 'node:crypto';

import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { JwtService } from '@nestjs/jwt';

import { Test } from '@nestjs/testing';

import request from 'supertest';

import { App } from 'supertest/types';

import { AppModule } from '../src/app.module';

import { PrismaService } from '../src/shared/prisma/prisma.service';

import {
  buildNotificationDedupKey,
  persistNotification,
} from '../src/shared/notifications/notification-persistence';

import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

import {
  assertConnectedTestDatabase,
} from './helpers/test-database-safety';

describe('Sprint 11A notification HTTP endpoints', () => {
  let app: INestApplication<App>;

  let prisma: PrismaService;

  let ownerId: string;
  let otherId: string;
  let disabledId: string;

  let ownerToken: string;
  let otherToken: string;
  let disabledToken: string;
  let wrongPurposeToken: string;
  let expiredToken: string;

  const endpoint = '/notifications';

  const auth = (token: string) => `Bearer ${token}`;

  async function createNotification(
    recipientAccountId = ownerId,
    category: 'MEMBERSHIP' | 'PAYMENT' = 'MEMBERSHIP',
  ) {
    const input = {
      recipientAccountId,
      category,
      kind: 'TEST_NOTIFICATION',
      transitionId: randomUUID(),
      title: 'Test notification',
      body: 'Sprint 11A HTTP test.',
      targetReference: null,
      occurredAt: new Date(),
    };

    await prisma.$transaction(async tx => {
      await persistNotification(tx, input);
    });

    return prisma.eventNotification.findUniqueOrThrow({
      where: {
        dedupKey: buildNotificationDedupKey(input),
      },
    });
  }

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = trackTestDatabaseResource(
      moduleFixture.createNestApplication(),
      application => application.close(),
    );

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    prisma = app.get(PrismaService);

    await assertConnectedTestDatabase(prisma);

    await app.init();

    const config = app.get(ConfigService);

    const jwt = new JwtService();

    const secret =
      config.getOrThrow<string>('JWT_ACCESS_SECRET');

    const createAccount = (
      name: string,
      status: 'ACTIVE' | 'DISABLED' = 'ACTIVE',
    ) =>
      prisma.account.create({
        data: {
          email: `${name}-${randomUUID()}@example.com`,
          role: 'STUDENT',
          status,
          passwordHash: 'test-only',
        },
      });

    ownerId = (
      await createAccount('sprint11-http-owner')
    ).id;

    otherId = (
      await createAccount('sprint11-http-other')
    ).id;

    disabledId = (
      await createAccount(
        'sprint11-http-disabled',
        'DISABLED',
      )
    ).id;

    const sign = (
      accountId: string,
      purpose = 'access',
      expiresIn = 3600,
    ) =>
      jwt.signAsync(
        {
          sub: accountId,
          role: 'STUDENT',
          purpose,
        },
        {
          secret,
          expiresIn,
        },
      );

    ownerToken = await sign(ownerId);

    otherToken = await sign(otherId);

    disabledToken = await sign(disabledId);

    wrongPurposeToken = await sign(
      ownerId,
      'refresh',
    );

    expiredToken = await sign(
      ownerId,
      'access',
      -60,
    );
  });

  beforeEach(async () => {
    await prisma.eventNotification.deleteMany({
      where: {
        recipientAccountId: {
          in: [ownerId, otherId, disabledId],
        },
      },
    });
  });

  afterAll(async () => {
    if (app) {
      await closeTestDatabaseResource(app);
    }
  });

  describe('Authentication', () => {
    it('rejects unauthenticated listing requests', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .expect(401);
    });

    it('rejects unauthenticated mutation requests', async () => {
      const id = randomUUID();

      await request(app.getHttpServer())
        .patch(`${endpoint}/${id}/read`)
        .expect(401);

      await request(app.getHttpServer())
        .patch(`${endpoint}/read-all`)
        .expect(401);

      await request(app.getHttpServer())
        .delete(`${endpoint}/${id}`)
        .expect(401);
    });

    it('rejects invalid access tokens', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .set('Authorization', auth('invalid-token'))
        .expect(401);
    });

    it('rejects expired access tokens', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .set('Authorization', auth(expiredToken))
        .expect(401);
    });

    it('rejects tokens with the wrong purpose', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .set('Authorization', auth(wrongPurposeToken))
        .expect(401);
    });

    it('rejects disabled accounts', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .set('Authorization', auth(disabledToken))
        .expect(401);
    });
  });

  describe('Notification listing', () => {
    it('returns only the authenticated account notifications', async () => {
      const own = await createNotification(ownerId);

      await createNotification(otherId);

      const response = await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .set('Authorization', auth(ownerToken))
        .expect(200);

      expect(response.body.total).toBe(1);

      expect(response.body.unreadCount).toBe(1);

      expect(response.body.items[0].id).toBe(own.id);

      expect(response.body.items[0].isRead).toBe(false);

      expect(response.body.items[0].dedupKey)
        .toBeUndefined();

      expect(response.body.items[0].recipientAccountId)
        .toBeUndefined();

      expect(response.headers['cache-control'])
        .toBe('private, no-store');
    });

    it('supports category filtering and pagination', async () => {
      await createNotification(ownerId, 'MEMBERSHIP');

      const payment = await createNotification(
        ownerId,
        'PAYMENT',
      );

      const response = await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .query({
          page: 1,
          limit: 1,
          category: 'PAYMENT',
          state: 'UNREAD',
        })
        .set('Authorization', auth(ownerToken))
        .expect(200);

      expect(response.body.total).toBe(1);

      expect(response.body.unreadCount).toBe(2);

      expect(response.body.items[0].id).toBe(payment.id);

      expect(response.body.page).toBe(1);

      expect(response.body.limit).toBe(1);
    });

    it('rejects invalid pagination', async () => {
      for (const query of [
        { page: 0 },
        { page: 1.5 },
        { limit: 101 },
        { limit: 'invalid' },
      ]) {
        await request(app.getHttpServer())
          .get(`${endpoint}/me`)
          .query(query)
          .set('Authorization', auth(ownerToken))
          .expect(400);
      }
    });

    it('rejects invalid categories and states', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .query({ category: 'INVALID' })
        .set('Authorization', auth(ownerToken))
        .expect(400);

      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .query({ state: 'INVALID' })
        .set('Authorization', auth(ownerToken))
        .expect(400);
    });

    it('rejects attempts to supply another account ID', async () => {
      await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .query({ accountId: otherId })
        .set('Authorization', auth(ownerToken))
        .expect(400);
    });
  });

  describe('Notification mutations', () => {
    it('marks an individual notification as read', async () => {
      const row = await createNotification();

      const response = await request(app.getHttpServer())
        .patch(`${endpoint}/${row.id}/read`)
        .set('Authorization', auth(ownerToken))
        .send({})
        .expect(200);

      expect(response.body.isRead).toBe(true);

      expect(response.body.alreadyRead).toBe(false);

      expect(response.body.readAt).toBeTruthy();

      const repeated = await request(app.getHttpServer())
        .patch(`${endpoint}/${row.id}/read`)
        .set('Authorization', auth(ownerToken))
        .send({})
        .expect(200);

      expect(repeated.body.alreadyRead).toBe(true);

      expect(repeated.body.readAt)
        .toBe(response.body.readAt);
    });

    it('marks all own notifications as read', async () => {
      await createNotification(ownerId);

      await createNotification(ownerId, 'PAYMENT');

      const other = await createNotification(otherId);

      const response = await request(app.getHttpServer())
        .patch(`${endpoint}/read-all`)
        .set('Authorization', auth(ownerToken))
        .send({})
        .expect(200);

      expect(response.body.updatedCount).toBe(2);

      const unchanged =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: other.id },
        });

      expect(unchanged.readAt).toBeNull();
    });

    it('soft-deletes an own notification', async () => {
      const row = await createNotification();

      const response = await request(app.getHttpServer())
        .delete(`${endpoint}/${row.id}`)
        .set('Authorization', auth(ownerToken))
        .expect(200);

      expect(response.body).toEqual({
        id: row.id,
        deleted: true,
      });

      const stored =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      expect(stored.deletedAt).toBeInstanceOf(Date);

      const listing = await request(app.getHttpServer())
        .get(`${endpoint}/me`)
        .set('Authorization', auth(ownerToken))
        .expect(200);

      expect(listing.body.total).toBe(0);

      expect(listing.body.unreadCount).toBe(0);
    });

    it('rejects operations on deleted notifications', async () => {
      const row = await createNotification();

      await request(app.getHttpServer())
        .delete(`${endpoint}/${row.id}`)
        .set('Authorization', auth(ownerToken))
        .expect(200);

      await request(app.getHttpServer())
        .patch(`${endpoint}/${row.id}/read`)
        .set('Authorization', auth(ownerToken))
        .send({})
        .expect(404);

      await request(app.getHttpServer())
        .delete(`${endpoint}/${row.id}`)
        .set('Authorization', auth(ownerToken))
        .expect(404);
    });

    it('prevents cross-account notification mutations', async () => {
      const row = await createNotification(ownerId);

      await request(app.getHttpServer())
        .patch(`${endpoint}/${row.id}/read`)
        .set('Authorization', auth(otherToken))
        .send({})
        .expect(404);

      await request(app.getHttpServer())
        .delete(`${endpoint}/${row.id}`)
        .set('Authorization', auth(otherToken))
        .expect(404);

      const unchanged =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      expect(unchanged.readAt).toBeNull();

      expect(unchanged.deletedAt).toBeNull();
    });

    it('rejects invalid notification UUIDs', async () => {
      await request(app.getHttpServer())
        .patch(`${endpoint}/invalid-id/read`)
        .set('Authorization', auth(ownerToken))
        .send({})
        .expect(400);

      await request(app.getHttpServer())
        .delete(`${endpoint}/invalid-id`)
        .set('Authorization', auth(ownerToken))
        .expect(400);
    });

    it('rejects unexpected mutation request bodies', async () => {
      const row = await createNotification();

      await request(app.getHttpServer())
        .patch(`${endpoint}/${row.id}/read`)
        .set('Authorization', auth(ownerToken))
        .send({ accountId: otherId })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`${endpoint}/read-all`)
        .set('Authorization', auth(ownerToken))
        .send({ accountId: otherId })
        .expect(400);

      await request(app.getHttpServer())
        .delete(`${endpoint}/${row.id}`)
        .set('Authorization', auth(ownerToken))
        .send({ accountId: otherId })
        .expect(400);

      const unchanged =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      expect(unchanged.readAt).toBeNull();

      expect(unchanged.deletedAt).toBeNull();
    });
  });
});