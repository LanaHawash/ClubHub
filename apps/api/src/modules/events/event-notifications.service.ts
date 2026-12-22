import {
  BadRequestException,
  ForbiddenException,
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
    private readonly prisma:
      PrismaService,
  ) {}

  private async assertActiveAccount(
    tx: Prisma.TransactionClient,

    accountId: string,
  ): Promise<void> {
    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          status: true,
        },
      });

    if (
      !account ||

      account.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'An active account is required.',
      );
    }
  }

  async listOwnNotifications(
    accountId: string,

    query: EventNotificationQueryDto,
  ) {
    const page =
      query.page ?? 1;

    const limit =
      query.limit ?? 20;

    const state =
      query.state ?? 'ALL';

    if (
      !Number.isSafeInteger(page) ||

      page < 1 ||

      page > 1000000 ||

      !Number.isSafeInteger(limit) ||

      limit < 1 ||

      limit > 100 ||

      !['ALL', 'READ', 'UNREAD'].includes(
        state,
      )
    ) {
      throw new BadRequestException(
        'Invalid notification pagination or state.',
      );
    }

    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveAccount(
          tx,

          accountId,
        );

        const where:
          Prisma.EventNotificationWhereInput = {
            recipientAccountId:
              accountId,

              deletedAt: null,
              eventId: { not: null },

            ...(state === 'READ'
              ? {
                  readAt: {
                    not: null,
                  },
                }
              : {}),

            ...(state === 'UNREAD'
              ? {
                  readAt: null,
                }
              : {}),
          };

        const total =
          await tx.eventNotification.count({
            where,
          });

       /*
 * The total already represents unread
 * notifications when the UNREAD filter
 * is selected.
 */
const unreadCount =
  state === 'UNREAD'
    ? total
    : await tx.eventNotification.count({
  where: {
    recipientAccountId: accountId,
    deletedAt: null,
    eventId: { not: null },
    readAt: null,
  },
});

        const notifications =
          await tx.eventNotification.findMany({
            where,

            select:
              notificationSelect,

            orderBy: [
              {
                createdAt: 'desc',
              },

              {
                id: 'asc',
              },
            ],

            skip:
              (page - 1) * limit,

            take:
              limit,
          });

        return {
          items:
            notifications.map(
              notification => ({
                ...notification,

                isRead:
                  notification.readAt !== null,
              }),
            ),

          total,

          unreadCount,

          page,

          limit,

          state,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .RepeatableRead,
      },
    );
  }

  async markOwnNotificationRead(
    notificationId: string,

    accountId: string,
  ) {
    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveAccount(
          tx,

          accountId,
        );

        const now =
          await getEventTransactionTime(
            tx,
          );

        /*
         * Only the owner can update an unread
         * notification.
         *
         * Repeated requests preserve the
         * original read timestamp.
         */
        const updated =
          await tx.eventNotification.updateMany({
           where: {
                id: notificationId,
                recipientAccountId: accountId,
                deletedAt: null,
                eventId: { not: null },
                readAt: null,
              },

            data: {
              readAt:
                now,
            },
          });

        const notification =
          await tx.eventNotification.findFirst({
            where: {
            id: notificationId,
            recipientAccountId: accountId,
            deletedAt: null,
            eventId: { not: null },
          },

            select:
              notificationSelect,
          });

        if (!notification) {
          throw new NotFoundException(
            'Notification not found.',
          );
        }

        return {
          ...notification,

          isRead: true,

          alreadyRead:
            updated.count === 0,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .ReadCommitted,
      },
    );
  }
}