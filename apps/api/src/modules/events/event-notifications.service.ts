import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  authorizeNotificationScope,
  type NotificationScope,
} from '../../shared/notifications/notification-authorization';

import type {
  EventNotificationQueryDto,
} from './dto/event-notification-query.dto';

const notificationSelect = {
  id: true,
  eventId: true,
  kind: true,
  title: true,
  body: true,
  targetReference: true,
  createdAt: true,
  readAt: true,
} satisfies Prisma.EventNotificationSelect;

@Injectable()
export class EventNotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  async listOwnNotifications(
    accountId: string,
    query: EventNotificationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const state = query.state ?? 'ALL';

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 1000000 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !['ALL', 'READ', 'UNREAD'].includes(state)
    ) {
      throw new BadRequestException(
        'Invalid notification pagination or state.',
      );
    }

    return this.prisma.$transaction(
      async tx => {
        const visibleWhere =
          await authorizeNotificationScope(
            tx,
            this.clubAdminAssignments,
            accountId,
            query,
          );

        const where: Prisma.EventNotificationWhereInput = {
          ...visibleWhere,

          eventId: { not: null },

          ...(state === 'READ'
            ? { readAt: { not: null } }
            : {}),

          ...(state === 'UNREAD'
            ? { readAt: null }
            : {}),
        };

        const total =
          await tx.eventNotification.count({
            where,
          });

        const unreadCount =
          state === 'UNREAD'
            ? total
            : await tx.eventNotification.count({
                where: {
                  ...visibleWhere,
                  eventId: { not: null },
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
    scope: NotificationScope = {},
  ) {
    return this.prisma.$transaction(
      async tx => {
        const visibleWhere =
          await authorizeNotificationScope(
            tx,
            this.clubAdminAssignments,
            accountId,
            scope,
            true,
          );

        const now =
          await getEventTransactionTime(tx);

        const updated =
          await tx.eventNotification.updateMany({
            where: {
              ...visibleWhere,
              id: notificationId,
              eventId: { not: null },
              readAt: null,
            },

            data: {
              readAt: now,
            },
          });

        const notification =
          await tx.eventNotification.findFirst({
            where: {
              ...visibleWhere,
              id: notificationId,
              eventId: { not: null },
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
}