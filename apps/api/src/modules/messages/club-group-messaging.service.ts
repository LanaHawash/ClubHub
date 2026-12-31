import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client';
import {
  lockMembershipClub,
  getMembershipTransactionTime,
} from '../../shared/membership/membership-lock';
import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  ClubGroupMessagingAuthorizationService,
  ClubGroupContext,
  AuthorizedClubGroupAccess,
} from './club-group-messaging-authorization.service';

type GroupMode = 'EVERYONE' | 'ADMINS_ONLY';

@Injectable()
export class ClubGroupMessagingService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly authorization:
      ClubGroupMessagingAuthorizationService,
  ) {}
private async lockGroupAccess(
  tx: Prisma.TransactionClient,
  accountId: string,
  clubId: string,
  context: ClubGroupContext,
): Promise<AuthorizedClubGroupAccess> {
  // Reject unauthorized requests before acquiring locks.
 const initialAccess =
  await this.authorization.assertAccess(
    tx,
    accountId,
    clubId,
    context,
  );

  // Coordinate with club and membership lifecycle operations.
  await lockMembershipClub(
    tx,
    initialAccess.clubId,
  );

  // Coordinate with account disabling.
  const accounts = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id"
    FROM "Account"
    WHERE "id" = ${initialAccess.accountId}::uuid
    FOR UPDATE
  `;

  if (accounts.length === 0) {
    throw new ForbiddenException(
      'Account is not available.',
    );
  }

  // Coordinate with administrator assignment revocation.
  if (context === 'CLUB_ADMIN') {
    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "ClubAdminAssignment"
      WHERE "clubId" = ${initialAccess.clubId}::uuid
        AND "accountId" = ${initialAccess.accountId}::uuid
        AND "revokedAt" IS NULL
      ORDER BY "id"
      FOR UPDATE
    `;
  }

  // Evaluate eligibility using database time after waiting.
  const now =
    await getMembershipTransactionTime(tx);

  return this.authorization.assertAccess(
    tx,
    initialAccess.accountId,
    initialAccess.clubId,
    context,
    now,
  );
}
  private async ensureConversation(
    tx: Prisma.TransactionClient,
    clubId: string,
  ) {
    return tx.clubGroupConversation.upsert({
      where: {
        clubId,
      },

      create: {
        clubId,
      },

      update: {},
    });
  }

  private async lockConversation(
    tx: Prisma.TransactionClient,
    conversationId: string,
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT "id"
      FROM "ClubGroupConversation"
      WHERE "id" = ${conversationId}::uuid
      FOR UPDATE
    `;
  }

  private async getReadSequence(
    tx: Prisma.TransactionClient,
    conversationId: string,
    access: AuthorizedClubGroupAccess,
  ): Promise<bigint> {
    const state =
      await tx.clubGroupReadState.findUnique({
        where: {
          conversationId_accountId_context: {
            conversationId,
            accountId: access.accountId,
            context: access.context,
          },
        },

        select: {
          lastReadSequence: true,
        },
      });

    return state?.lastReadSequence ?? 0n;
  }

  private parseSequence(
    value: string,
    allowZero = false,
  ): bigint {
    if (!/^(0|[1-9]\d{0,18})$/.test(value)) {
      throw new BadRequestException(
        'Invalid message sequence.',
      );
    }

    const sequence = BigInt(value);

    if (
      sequence > 9223372036854775807n ||
      (!allowZero && sequence === 0n)
    ) {
      throw new BadRequestException(
        'Invalid message sequence.',
      );
    }

    return sequence;
  }
private buildHistoryScopeKey(
  access: AuthorizedClubGroupAccess,
): string {
  if (access.context === 'CLUB_ADMIN') {
    return 'CLUB_ADMIN';
  }

  const periods = access.membershipPeriods
    .map(period => [
      period.activatedAt.toISOString(),
      period.expiresAt.toISOString(),
    ])
    .sort((a, b) =>
      a[0].localeCompare(b[0]) ||
      a[1].localeCompare(b[1]),
    );

  return JSON.stringify([
    access.context,
    periods,
  ]);
}
  private serializeMessage(message: {
    id: string;
    conversationId: string;
    senderAccountId: string;
    clientMessageId: string;
    body: string;
    sequence: bigint;
    createdAt: Date;
  }) {
    return {
      ...message,
      sequence: message.sequence.toString(),
    };
  }
private async getSenderDisplayNames(
  tx: Prisma.TransactionClient,
  accountIds: string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(accountIds)];

  if (ids.length === 0) {
    return new Map();
  }

  const accounts = await tx.account.findMany({
    where: {
      id: {
        in: ids,
      },
    },

    select: {
      id: true,

      universityStudent: {
        select: {
          fullName: true,
        },
      },
    },
  });

  return new Map(
    accounts.map(account => [
      account.id,
      account.universityStudent?.fullName?.trim() ||
        'Group member',
    ]),
  );
}
  private async countUnread(
    tx: Prisma.TransactionClient,
    conversationId: string,
    access: AuthorizedClubGroupAccess,
    lastReadSequence: bigint,
  ): Promise<number> {
    return tx.clubGroupMessage.count({
      where: {
        conversationId,

        senderAccountId: {
          not: access.accountId,
        },

        sequence: {
          gt: lastReadSequence,
        },

        ...this.authorization.buildHistoryFilter(
          access,
        ),
      },
    });
  }
  async listGroups(
  accountId: string,
  context: ClubGroupContext,
) {
  const clubs = await this.prisma.$transaction(
    async (tx) => {
      const account = await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,
          status: true,
          universityStudentId: true,
        },
      });

      if (
        !account ||
        account.status !== 'ACTIVE' ||
        account.role !== 'STUDENT' ||
        !account.universityStudentId
      ) {
        throw new ForbiddenException(
          'Group messaging access is not authorized.',
        );
      }

      const now = new Date();

      const activeMembership = {
        studentId: account.universityStudentId,

        activatedAt: {
          lte: now,
        },

        expiresAt: {
          gt: now,
        },
      };

      if (context === 'STUDENT') {
        return tx.club.findMany({
          where: {
            status: 'ACTIVE',

            memberships: {
              some: activeMembership,
            },
          },

          select: {
            id: true,
            name: true,
          },

          orderBy: {
            name: 'asc',
          },
        });
      }

      if (context !== 'CLUB_ADMIN') {
        throw new ForbiddenException(
          'Invalid group messaging context.',
        );
      }

      const assignments =
        await tx.clubAdminAssignment.findMany({
          where: {
            accountId,

            revokedAt: null,

            club: {
              status: 'ACTIVE',

              memberships: {
                some: activeMembership,
              },
            },
          },

          select: {
            club: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        });

      return Array.from(
        new Map(
          assignments.map(({ club }) => [
            club.id,
            club,
          ]),
        ).values(),
      );
    },
  );

  const items = [];

  for (const club of clubs) {
    try {
      const conversation =
        await this.getConversation(
          accountId,
          club.id,
          context,
        );

      items.push({
        ...conversation,
        club,
        context,
      });
    } catch (error) {
      if (error instanceof ForbiddenException) {
        continue;
      }

      throw error;
    }
  }

  items.sort((a, b) => {
    const aTime =
      a.lastMessage?.createdAt.getTime() ?? 0;

    const bTime =
      b.lastMessage?.createdAt.getTime() ?? 0;

    return (
      bTime - aTime ||
      a.club.name.localeCompare(b.club.name) ||
      a.club.id.localeCompare(b.club.id)
    );
  });

  return {
    items,

    unreadCount: items.reduce(
      (total, item) =>
        total + item.unreadCount,
      0,
    ),
  };
}

  async getConversation(
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const access =
  await this.lockGroupAccess(
    tx,
    accountId,
    clubId,
    context,
  );

        const conversation =
          await this.ensureConversation(
            tx,
            access.clubId,
          );

        const lastReadSequence =
          await this.getReadSequence(
            tx,
            conversation.id,
            access,
          );

        const lastMessage =
          await tx.clubGroupMessage.findFirst({
            where: {
              conversationId: conversation.id,

              ...this.authorization.buildHistoryFilter(
                access,
              ),
            },

            orderBy: {
              sequence: 'desc',
            },
          });
const senderNames =
  await this.getSenderDisplayNames(
    tx,
    lastMessage
      ? [lastMessage.senderAccountId]
      : [],
  );
        const unreadCount =
          await this.countUnread(
            tx,
            conversation.id,
            access,
            lastReadSequence,
          );

        return {
          id: conversation.id,

          clubId: conversation.clubId,

          mode: conversation.mode,

          canSend:
            context === 'CLUB_ADMIN' ||
            conversation.mode === 'EVERYONE',

          canChangeMode:
            context === 'CLUB_ADMIN',

          lastSequence:
            lastMessage?.sequence.toString() ?? '0',

          lastReadSequence:
            lastReadSequence.toString(),

          unreadCount,

           lastMessage: lastMessage
  ? {
      ...this.serializeMessage(lastMessage),

      senderDisplayName:
        senderNames.get(
          lastMessage.senderAccountId,
        ) ?? 'Group member',
            }
        : null,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async listMessages(
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
    beforeSequence?: string,
    limit = 30,
  ) {
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException(
        'Invalid page size.',
      );
    }

    const before =
      beforeSequence === undefined
        ? undefined
        : this.parseSequence(beforeSequence);

    return this.prisma.$transaction(
      async (tx) => {
        const access =
            await this.lockGroupAccess(
                tx,
                accountId,
                clubId,
                context,
            );

        const conversation =
          await this.ensureConversation(
            tx,
            access.clubId,
          );

        const messages =
          await tx.clubGroupMessage.findMany({
            where: {
              conversationId: conversation.id,

              ...(before !== undefined
                ? {
                    sequence: {
                      lt: before,
                    },
                  }
                : {}),

              ...this.authorization.buildHistoryFilter(
                access,
              ),
            },

            orderBy: {
              sequence: 'desc',
            },

            take: limit + 1,
          });

        const hasMore =
          messages.length > limit;

        const page =
          messages.slice(0, limit);
const senderNames =
  await this.getSenderDisplayNames(
    tx,
    page.map(message => message.senderAccountId),
  );
        const nextBeforeSequence =
          hasMore && page.length > 0
            ? page[page.length - 1]
                .sequence.toString()
            : null;

        const lastReadSequence =
          await this.getReadSequence(
            tx,
            conversation.id,
            access,
          );

        return {
          conversationId: conversation.id,
        historyScopeKey:
             this.buildHistoryScopeKey(access),
          mode: conversation.mode,

          canSend:
            context === 'CLUB_ADMIN' ||
            conversation.mode === 'EVERYONE',

          lastReadSequence:
            lastReadSequence.toString(),

          items: page
            .reverse()
            .map(message => ({
                ...this.serializeMessage(message),

                senderDisplayName:
                senderNames.get(message.senderAccountId) ??
                'Group member',
            })),

            hasMore,

          nextBeforeSequence,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async sendMessage(
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
    clientMessageId: string,
    body: string,
  ) {
    const normalizedBody = body.trim();

    if (
      normalizedBody.length === 0 ||
      normalizedBody.length > 4000 ||
      normalizedBody.includes('\u0000')
    ) {
      throw new BadRequestException(
        'Invalid message content.',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
       const initialAccess =
  await this.lockGroupAccess(
    tx,
    accountId,
    clubId,
    context,
  );

        const conversation =
          await this.ensureConversation(
            tx,
            initialAccess.clubId,
          );

        await this.lockConversation(
          tx,
          conversation.id,
        );

        const now =
  await getMembershipTransactionTime(tx);

const access =
  await this.authorization.assertAccess(
    tx,
    accountId,
    clubId,
    context,
    now,
  );

        const currentConversation =
          await tx.clubGroupConversation.findUniqueOrThrow({
            where: {
              id: conversation.id,
            },
          });

        this.authorization.assertCanSend(
          access,
          currentConversation.mode,
        );

        const existing =
          await tx.clubGroupMessage.findUnique({
            where: {
              conversationId_senderAccountId_clientMessageId: {
                conversationId: conversation.id,

                senderAccountId:
                  access.accountId,

                clientMessageId,
              },
            },
          });

        if (existing) {
          if (
            existing.body !== normalizedBody
          ) {
            throw new ConflictException(
              'Message ID has already been used.',
            );
          }

          const visible =
            await tx.clubGroupMessage.findFirst({
              where: {
                id: existing.id,

                ...this.authorization.buildHistoryFilter(
                  access,
                ),
              },

              select: {
                id: true,
              },
            });

          if (!visible) {
            throw new ConflictException(
              'Message ID has already been used.',
            );
          }

          return this.serializeMessage(
            existing,
          );
        }

        const updatedConversation =
          await tx.clubGroupConversation.update({
            where: {
              id: conversation.id,
            },

            data: {
              lastSequence: {
                increment: 1,
              },
            },

            select: {
              lastSequence: true,
            },
          });

        const message =
          await tx.clubGroupMessage.create({
            data: {
              conversationId: conversation.id,

              senderAccountId:
                access.accountId,

              clientMessageId,

              body: normalizedBody,

              sequence:
                updatedConversation.lastSequence,

              createdAt: now,
            },
          });

               return this.serializeMessage(message);
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async markRead(
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
    throughSequence: string,
  ) {
    const requestedSequence =
      this.parseSequence(
        throughSequence,
        true,
      );

    return this.prisma.$transaction(
      async (tx) => {
        const initialAccess =
  await this.lockGroupAccess(
    tx,
    accountId,
    clubId,
    context,
  );

        const conversation =
          await this.ensureConversation(
            tx,
            initialAccess.clubId,
          );

        await this.lockConversation(
          tx,
          conversation.id,
        );

       const now =
  await getMembershipTransactionTime(tx);

const access =
  await this.authorization.assertAccess(
    tx,
    accountId,
    clubId,
    context,
    now,
  );

        if (requestedSequence > 0n) {
          const visibleMessage =
            await tx.clubGroupMessage.findFirst({
              where: {
                conversationId: conversation.id,

                sequence: requestedSequence,

                ...this.authorization.buildHistoryFilter(
                  access,
                ),
              },

              select: {
                id: true,
              },
            });

          if (!visibleMessage) {
            throw new BadRequestException(
              'Invalid read sequence.',
            );
          }
        }

        const currentSequence =
          await this.getReadSequence(
            tx,
            conversation.id,
            access,
          );

        const nextSequence =
          requestedSequence > currentSequence
            ? requestedSequence
            : currentSequence;

        if (nextSequence > currentSequence) {
          await tx.clubGroupReadState.upsert({
            where: {
              conversationId_accountId_context: {
                conversationId: conversation.id,

                accountId: access.accountId,

                context: access.context,
              },
            },

            create: {
              conversationId: conversation.id,

              accountId: access.accountId,

              context: access.context,

              lastReadSequence: nextSequence,
            },

            update: {
              lastReadSequence: nextSequence,
            },
          });
        }

                return {
          conversationId: conversation.id,

          lastReadSequence:
            nextSequence.toString(),
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async unreadCount(
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const access =
  await this.lockGroupAccess(
    tx,
    accountId,
    clubId,
    context,
  );

        const conversation =
          await tx.clubGroupConversation.findUnique({
            where: {
              clubId: access.clubId,
            },

            select: {
              id: true,
            },
          });

        if (!conversation) {
          return {
            unreadCount: 0,
          };
        }

        const lastReadSequence =
          await this.getReadSequence(
            tx,
            conversation.id,
            access,
          );

        const unreadCount =
          await this.countUnread(
            tx,
            conversation.id,
            access,
            lastReadSequence,
          );

                return {
          unreadCount,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  async updateMode(
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
    mode: GroupMode,
  ) {
    if (
      mode !== 'EVERYONE' &&
      mode !== 'ADMINS_ONLY'
    ) {
      throw new BadRequestException(
        'Invalid group messaging mode.',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const initialAccess =
  await this.lockGroupAccess(
    tx,
    accountId,
    clubId,
    context,
  );

        this.authorization.assertCanChangeMode(
          initialAccess,
        );

        const conversation =
          await this.ensureConversation(
            tx,
            initialAccess.clubId,
          );

        await this.lockConversation(
          tx,
          conversation.id,
        );

        const now =
  await getMembershipTransactionTime(tx);

const access =
  await this.authorization.assertAccess(
    tx,
    accountId,
    clubId,
    context,
    now,
  );
        this.authorization.assertCanChangeMode(
          access,
        );

        const updated =
          await tx.clubGroupConversation.update({
            where: {
              id: conversation.id,
            },

            data: {
              mode,
            },

            select: {
              id: true,
              clubId: true,
              mode: true,
            },
          });

         return updated;
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }
}