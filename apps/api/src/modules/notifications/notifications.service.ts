import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  NotificationCategory,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import type {
  NotificationQueryDto,
} from './dto/notification-query.dto';

const notificationSelect = {
  id: true,
  eventId: true,
  category: true,
  kind: true,
  title: true,
  body: true,
  targetReference: true,
  createdAt: true,
  readAt: true,
} satisfies Prisma.EventNotificationSelect;

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async assertActiveAccount(
    tx: Prisma.TransactionClient,
    accountId: string,
  ): Promise<void> {
    const account = await tx.account.findUnique({
      where: {
        id: accountId,
      },
      select: {
        status: true,
      },
    });

    if (!account || account.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'An active account is required.',
      );
    }
  }

  async listOwnNotifications(
    accountId: string,
    query: NotificationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const state = query.state ?? 'ALL';
    const category = query.category;

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !['ALL', 'READ', 'UNREAD'].includes(state) ||
      (
        category !== undefined &&
        !Object.values(NotificationCategory).includes(category)
      )
    ) {
      throw new BadRequestException(
        'Invalid notification pagination, state or category.',
      );
    }

    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveAccount(tx, accountId);

        const visibleWhere: Prisma.EventNotificationWhereInput = {
          recipientAccountId: accountId,
          deletedAt: null,
        };

        const where: Prisma.EventNotificationWhereInput = {
          ...visibleWhere,

          ...(category !== undefined
            ? { category }
            : {}),

          ...(state === 'READ'
            ? { readAt: { not: null } }
            : {}),

          ...(state === 'UNREAD'
            ? { readAt: null }
            : {}),
        };

        const total = await tx.eventNotification.count({
          where,
        });

        const unreadCount =
          state === 'UNREAD' && category === undefined
            ? total
            : await tx.eventNotification.count({
                where: {
                  ...visibleWhere,
                  readAt: null,
                },
              });

        const notifications =
          await tx.eventNotification.findMany({
            where,
            select: notificationSelect,
            orderBy: [
              { createdAt: 'desc' },
              { id: 'asc' },
            ],
            skip: (page - 1) * limit,
            take: limit,
          });

        return {
          items: notifications.map(notification => ({
            ...notification,
            isRead: notification.readAt !== null,
          })),

          total,
          unreadCount,
          page,
          limit,
          state,
          category: category ?? null,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  async markOwnNotificationRead(
    notificationId: string,
    accountId: string,
  ) {
    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveAccount(tx, accountId);

        const now = await getEventTransactionTime(tx);

        const updated =
          await tx.eventNotification.updateMany({
            where: {
              id: notificationId,
              recipientAccountId: accountId,
              deletedAt: null,
              readAt: null,
            },

            data: {
              readAt: now,
            },
          });

        const notification =
          await tx.eventNotification.findFirst({
            where: {
              id: notificationId,
              recipientAccountId: accountId,
              deletedAt: null,
            },

            select: notificationSelect,
          });

        if (!notification) {
          throw new NotFoundException(
            'Notification not found.',
          );
        }

        return {
          ...notification,
          isRead: true,
          alreadyRead: updated.count === 0,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async markAllOwnNotificationsRead(
    accountId: string,
  ) {
    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveAccount(tx, accountId);

        const now = await getEventTransactionTime(tx);

        const updated =
          await tx.eventNotification.updateMany({
            where: {
              recipientAccountId: accountId,
              deletedAt: null,
              readAt: null,
            },

            data: {
              readAt: now,
            },
          });

        return {
          updatedCount: updated.count,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async deleteOwnNotification(
    notificationId: string,
    accountId: string,
  ) {
    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveAccount(tx, accountId);

        const now = await getEventTransactionTime(tx);

        const updated =
          await tx.eventNotification.updateMany({
            where: {
              id: notificationId,
              recipientAccountId: accountId,
              deletedAt: null,
            },

            data: {
              deletedAt: now,
            },
          });

        if (updated.count === 0) {
          throw new NotFoundException(
            'Notification not found.',
          );
        }

        return {
          id: notificationId,
          deleted: true,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }
}