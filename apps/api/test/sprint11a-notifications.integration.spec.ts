import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { NotificationsService } from '../src/modules/notifications/notifications.service';
import {
  ClubAdminAssignmentsService,
} from '../src/modules/clubs/club-admin-assignments.service';
import { EventNotificationsService } from '../src/modules/events/event-notifications.service';

import { PrismaService } from '../src/shared/prisma/prisma.service';

import {
  buildNotificationDedupKey,
  persistNotification,
  persistNotifications,
  persistIndividualNotifications,
} from '../src/shared/notifications/notification-persistence';

import type {
  PersistNotificationInput,
} from '../src/shared/notifications/notification-persistence';

import {
  createClub,
  eventData,
} from './helpers/notification-fixtures';

import {
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

import {
  assertConnectedTestDatabase,
} from './helpers/test-database-safety';

describe('Sprint 11A unified notifications in PostgreSQL', () => {
  let prisma: PrismaService;
  let service: NotificationsService;
  let legacyService: EventNotificationsService;

  let ownerId: string;
  let otherId: string;
  let disabledId: string;
  let eventId: string;

  const occurredAt =
    new Date('2026-12-22T12:00:00Z');

  function makeInput(
    overrides: Partial<PersistNotificationInput> = {},
  ): PersistNotificationInput {
    return {
      recipientAccountId: ownerId,
      context: 'PERSONAL',
      category: 'MEMBERSHIP',
      kind: 'MEMBERSHIP_ACTIVATED',
      transitionId: randomUUID(),
      title: 'Membership activated',
      body: 'Your membership is active.',
      targetReference: 'membership:fixture',
      occurredAt,
      ...overrides,
    };
  }

  async function createNotification(
    overrides: Partial<PersistNotificationInput> = {},
  ) {
    const input = makeInput(overrides);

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
    prisma = trackTestDatabaseResource(
      new PrismaService(),
      client => client.$disconnect(),
    );

    await assertConnectedTestDatabase(prisma);

   service = new NotificationsService(
  prisma,
  new ClubAdminAssignmentsService(prisma),
);

    legacyService =
     new EventNotificationsService(
  prisma,
  new ClubAdminAssignmentsService(prisma),
)

    await prisma.$transaction(async tx => {
      const createAccount = (
        name: string,
        status: 'ACTIVE' | 'DISABLED' = 'ACTIVE',
      ) =>
        tx.account.create({
          data: {
            email: `${name}-${randomUUID()}@example.com`,
            role: 'STUDENT',
            status,
            passwordHash: 'test-only',
          },
        });

      ownerId = (
        await createAccount('sprint11-owner')
      ).id;

      otherId = (
        await createAccount('sprint11-other')
      ).id;

      disabledId = (
        await createAccount(
          'sprint11-disabled',
          'DISABLED',
        )
      ).id;

      const club = await createClub(
        tx,
        'sprint11-notifications',
      );

      const event = await tx.event.create({
        data: eventData(
          club.id,
          'Sprint 11 notification fixture',
        ),
      });

      eventId = event.id;
    });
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

  describe('Notification persistence', () => {
    it('persists notifications without an event association', async () => {
      const row = await createNotification({
        eventId: null,
        targetReference: null,
      });

      expect(row.eventId).toBeNull();
      expect(row.targetReference).toBeNull();
      expect(row.category).toBe('MEMBERSHIP');
      expect(row.readAt).toBeNull();
      expect(row.deletedAt).toBeNull();
    });

    it('persists event-associated notifications', async () => {
      const row = await createNotification({
        category: 'CERTIFICATE',
        kind: 'CERTIFICATE_ISSUED',
        eventId,
      });

      expect(row.eventId).toBe(eventId);
      expect(row.category).toBe('CERTIFICATE');
    });

    it('deduplicates repeated transitions', async () => {
      const input = makeInput();

      await prisma.$transaction(async tx => {
        await persistNotification(tx, input);

        await persistNotification(tx, {
          ...input,
          title: 'Changed title',
        });
      });

      const rows =
        await prisma.eventNotification.findMany({
          where: {
            dedupKey:
              buildNotificationDedupKey(input),
          },
        });

      expect(rows).toHaveLength(1);
      expect(rows[0].title).toBe(input.title);
    });

    it('deduplicates recipients and excludes disabled accounts', async () => {
      const input = makeInput();

      await prisma.$transaction(async tx => {
        await persistNotifications(tx, {
          ...input,
          recipientAccountIds: [
            ownerId,
            otherId,
            ownerId,
            disabledId,
          ],
        });
      });

      const rows =
        await prisma.eventNotification.findMany({
          where: {
            recipientAccountId: {
              in: [ownerId, otherId, disabledId],
            },
          },
        });

      expect(rows).toHaveLength(2);

      expect(
        new Set(
          rows.map(row => row.recipientAccountId),
        ),
      ).toEqual(new Set([ownerId, otherId]));
    });

    it('persists individualized content for different recipients', async () => {
      await prisma.$transaction(async tx => {
        await persistIndividualNotifications(tx, [
          makeInput({
            recipientAccountId: ownerId,
            title: 'Owner notification',
          }),
          makeInput({
            recipientAccountId: otherId,
            title: 'Other notification',
          }),
        ]);
      });

      const owner =
        await service.listOwnNotifications(ownerId, {});

      const other =
        await service.listOwnNotifications(otherId, {});

      expect(owner.items[0].title)
        .toBe('Owner notification');

      expect(other.items[0].title)
        .toBe('Other notification');
    });

    it('rolls back notifications when the business transaction fails', async () => {
      const input = makeInput();

      await expect(
        prisma.$transaction(async tx => {
          await persistNotification(tx, input);

          throw new Error('Business rollback');
        }),
      ).rejects.toThrow('Business rollback');

      const row =
        await prisma.eventNotification.findUnique({
          where: {
            dedupKey:
              buildNotificationDedupKey(input),
          },
        });

      expect(row).toBeNull();
    });
  });

  describe('Listing and authorization', () => {
    it('lists only the recipient’s own notifications', async () => {
      const own = await createNotification();

      await createNotification({
        recipientAccountId: otherId,
      });

      const result =
        await service.listOwnNotifications(ownerId, {});

      expect(result.total).toBe(1);
      expect(result.unreadCount).toBe(1);
      expect(result.items[0].id).toBe(own.id);
    });

    it('rejects inactive and nonexistent accounts', async () => {
      await expect(
        service.listOwnNotifications(disabledId, {}),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        service.listOwnNotifications(randomUUID(), {}),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('filters by category while preserving the global unread count', async () => {
      await createNotification();

      await createNotification({
        category: 'PAYMENT',
        kind: 'PAYMENT_CONFIRMED',
      });

      const result =
        await service.listOwnNotifications(ownerId, {
          category: 'PAYMENT',
        });

      expect(result.total).toBe(1);
      expect(result.unreadCount).toBe(2);
      expect(result.items[0].category).toBe('PAYMENT');
    });

    it('filters read and unread notifications', async () => {
      const first = await createNotification();

      const second = await createNotification();

      await service.markOwnNotificationRead(
        first.id,
        ownerId,
      );

      const read =
        await service.listOwnNotifications(ownerId, {
          state: 'READ',
        });

      const unread =
        await service.listOwnNotifications(ownerId, {
          state: 'UNREAD',
        });

      expect(read.items.map(row => row.id))
        .toEqual([first.id]);

      expect(unread.items.map(row => row.id))
        .toEqual([second.id]);

      expect(read.unreadCount).toBe(1);
      expect(unread.unreadCount).toBe(1);
    });

    it('supports pagination and deterministic ordering', async () => {
      const first = await createNotification();

      const second = await createNotification();

      const third = await createNotification();

      const expected = [
        first.id,
        second.id,
        third.id,
      ].sort();

      const page1 =
        await service.listOwnNotifications(ownerId, {
          page: 1,
          limit: 2,
        });

      const page2 =
        await service.listOwnNotifications(ownerId, {
          page: 2,
          limit: 2,
        });

      expect(page1.total).toBe(3);
      expect(page2.total).toBe(3);

      expect([
        ...page1.items.map(row => row.id),
        ...page2.items.map(row => row.id),
      ]).toEqual(expected);
    });

    it('rejects invalid pagination', async () => {
      await expect(
        service.listOwnNotifications(ownerId, {
          page: 0,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.listOwnNotifications(ownerId, {
          limit: 101,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.listOwnNotifications(ownerId, {
          page: 1.5,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Read status and deletion', () => {
    it('marks a notification as read and preserves its first read timestamp', async () => {
      const row = await createNotification();

      const first =
        await service.markOwnNotificationRead(
          row.id,
          ownerId,
        );

      const second =
        await service.markOwnNotificationRead(
          row.id,
          ownerId,
        );

      expect(first.isRead).toBe(true);
      expect(first.alreadyRead).toBe(false);
      expect(first.readAt).toBeInstanceOf(Date);

      expect(second.alreadyRead).toBe(true);
      expect(second.readAt).toEqual(first.readAt);
    });

    it('prevents reading or deleting another account’s notification', async () => {
      const row = await createNotification({
        recipientAccountId: otherId,
      });

      await expect(
        service.markOwnNotificationRead(
          row.id,
          ownerId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        service.deleteOwnNotification(
          row.id,
          ownerId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      const unchanged =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      expect(unchanged.readAt).toBeNull();
      expect(unchanged.deletedAt).toBeNull();
    });

    it('marks all visible own notifications as read', async () => {
      await createNotification();

      await createNotification({
        category: 'PAYMENT',
      });

      const deleted = await createNotification();

      await service.deleteOwnNotification(
        deleted.id,
        ownerId,
      );

      const other = await createNotification({
        recipientAccountId: otherId,
      });

      const result =
        await service.markAllOwnNotificationsRead(
          ownerId,
        );

      expect(result.updatedCount).toBe(2);

      const ownerList =
        await service.listOwnNotifications(ownerId, {});

      expect(ownerList.unreadCount).toBe(0);

      const unchanged =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: other.id },
        });

      expect(unchanged.readAt).toBeNull();

      const deletedRow =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: deleted.id },
        });

      expect(deletedRow.readAt).toBeNull();

      expect(
        await service.markAllOwnNotificationsRead(
          ownerId,
        ),
      ).toEqual({ updatedCount: 0 });
    });

    it('soft-deletes a notification and excludes it from listings', async () => {
      const row = await createNotification();

      const result =
        await service.deleteOwnNotification(
          row.id,
          ownerId,
        );

      expect(result).toEqual({
        id: row.id,
        deleted: true,
      });

      const stored =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      expect(stored.deletedAt).toBeInstanceOf(Date);
      expect(stored.dedupKey).toBe(row.dedupKey);

      const list =
        await service.listOwnNotifications(ownerId, {});

      expect(list.total).toBe(0);
      expect(list.unreadCount).toBe(0);
    });

    it('rejects read and delete operations on deleted notifications', async () => {
      const row = await createNotification();

      await service.deleteOwnNotification(
        row.id,
        ownerId,
      );

      await expect(
        service.markOwnNotificationRead(
          row.id,
          ownerId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        service.deleteOwnNotification(
          row.id,
          ownerId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('does not resurrect a deleted notification after a retry', async () => {
      const input = makeInput();

      await prisma.$transaction(async tx => {
        await persistNotification(tx, input);
      });

      const row =
        await prisma.eventNotification.findUniqueOrThrow({
          where: {
            dedupKey:
              buildNotificationDedupKey(input),
          },
        });

      await service.deleteOwnNotification(
        row.id,
        ownerId,
      );

      const deleted =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      await prisma.$transaction(async tx => {
        await persistNotification(tx, input);
      });

      const after =
        await prisma.eventNotification.findUniqueOrThrow({
          where: { id: row.id },
        });

      expect(after).toEqual(deleted);

      const list =
        await service.listOwnNotifications(ownerId, {});

      expect(list.total).toBe(0);
    });

    it('rejects mutations by inactive accounts', async () => {
      const row = await createNotification();

      await expect(
        service.markOwnNotificationRead(
          row.id,
          disabledId,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        service.markAllOwnNotificationsRead(
          disabledId,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        service.deleteOwnNotification(
          row.id,
          disabledId,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('Legacy event notification compatibility', () => {
    it('includes event-associated notifications but excludes general notifications', async () => {
      await createNotification();

      const eventNotice = await createNotification({
        category: 'EVENT',
        kind: 'EVENT_UPDATED',
        eventId,
      });

      const certificateNotice =
        await createNotification({
          category: 'CERTIFICATE',
          kind: 'CERTIFICATE_ISSUED',
          eventId,
        });

      const result =
        await legacyService.listOwnNotifications(
          ownerId,
          {},
        );

      expect(result.total).toBe(2);
      expect(result.unreadCount).toBe(2);

      expect(
        new Set(result.items.map(row => row.id)),
      ).toEqual(
        new Set([
          eventNotice.id,
          certificateNotice.id,
        ]),
      );
    });

    it('excludes deleted notifications from legacy listings and mutations', async () => {
      const row = await createNotification({
        category: 'EVENT',
        eventId,
      });

      await service.deleteOwnNotification(
        row.id,
        ownerId,
      );

      const result =
        await legacyService.listOwnNotifications(
          ownerId,
          {},
        );

      expect(result.total).toBe(0);
      expect(result.unreadCount).toBe(0);

      await expect(
        legacyService.markOwnNotificationRead(
          row.id,
          ownerId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents the legacy endpoint from reading general notifications', async () => {
      const row = await createNotification();

      await expect(
        legacyService.markOwnNotificationRead(
          row.id,
          ownerId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('shares read status between legacy and unified services', async () => {
      const row = await createNotification({
        category: 'EVENT',
        eventId,
      });

      await legacyService.markOwnNotificationRead(
        row.id,
        ownerId,
      );

      const result =
        await service.listOwnNotifications(ownerId, {});

      expect(result.items[0].isRead).toBe(true);
      expect(result.unreadCount).toBe(0);
    });
  });
});