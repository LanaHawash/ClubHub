import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  lockMembershipClub,
} from '../../shared/membership/membership-lock';
import {
  StaffMessagingAuthorizationService,
  StaffMessagingScope,
} from './staff-messaging-authorization.service';

@Injectable()
export class StaffMessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization:
      StaffMessagingAuthorizationService,
  ) {}
private async lockMessagingContexts(
  tx: Prisma.TransactionClient,
  participants: {
    accountId: string;
    scope: StaffMessagingScope;
  }[],
): Promise<void> {
  const clubIds = [
    ...new Set(
      participants
        .filter(
          ({ scope }) =>
            scope.context === 'CLUB_ADMIN' &&
            scope.clubId,
        )
        .map(
          ({ scope }) =>
            scope.clubId!.toLowerCase(),
        ),
    ),
  ].sort();

  // Lock clubs before accounts and assignments.
  for (const clubId of clubIds) {
    await lockMembershipClub(tx, clubId);
  }

  const accountIds = [
    ...new Set(
      participants.map(
        ({ accountId }) =>
          accountId.toLowerCase(),
      ),
    ),
  ].sort();

  for (const accountId of accountIds) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`
      SELECT "id"
      FROM "Account"
      WHERE "id" = ${accountId}::uuid
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new ForbiddenException(
        'Messaging access denied.',
      );
    }
  }

  const administrativeContexts =
    participants
      .filter(
        ({ scope }) =>
          scope.context === 'CLUB_ADMIN' &&
          scope.clubId,
      )
      .sort((a, b) =>
        `${a.scope.clubId}:${a.accountId}`
          .localeCompare(
            `${b.scope.clubId}:${b.accountId}`,
          ),
      );

  for (const {
    accountId,
    scope,
  } of administrativeContexts) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "ClubAdminAssignment"
      WHERE "clubId" = ${scope.clubId!}::uuid
        AND "accountId" = ${accountId}::uuid
        AND "revokedAt" IS NULL
      ORDER BY "id"
      FOR UPDATE
    `;
  }
}
  private buildParticipantKey(
    accountId: string,
    scope: StaffMessagingScope,
  ): string {
    return [
      accountId.toLowerCase(),
      scope.context,
      scope.clubId?.toLowerCase() ?? '',
    ].join(':');
  }

  private buildConversationKey(
    senderAccountId: string,
    senderScope: StaffMessagingScope,
    recipientAccountId: string,
    recipientScope: StaffMessagingScope,
  ): string {
    return [
      this.buildParticipantKey(
        senderAccountId,
        senderScope,
      ),
      this.buildParticipantKey(
        recipientAccountId,
        recipientScope,
      ),
    ]
      .sort()
      .join('|');
  }

  async createConversation(
    senderAccountId: string,
    senderScope: StaffMessagingScope,
    recipientAccountId: string,
    recipientScope: StaffMessagingScope,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorization.assertStaffRecipientAccess(
        tx,
        senderAccountId,
        senderScope,
        recipientAccountId,
        recipientScope,
      );
await this.lockMessagingContexts(tx, [
  {
    accountId: senderAccountId,
    scope: senderScope,
  },
  {
    accountId: recipientAccountId,
    scope: recipientScope,
  },
]);
      const conversationKey =
        this.buildConversationKey(
          senderAccountId,
          senderScope,
          recipientAccountId,
          recipientScope,
        );

     // Serialize concurrent creation of the same conversation.
await tx.$queryRaw`
  SELECT pg_advisory_xact_lock(
    hashtextextended(${conversationKey}, 0)
  )::text
`;

// Authorization may have changed while waiting for the lock.
await this.authorization.assertStaffRecipientAccess(
  tx,
  senderAccountId,
  senderScope,
  recipientAccountId,
  recipientScope,
);

const existing =
        await tx.staffConversation.findUnique({
          where: {
            conversationKey,
          },
          select: {
            id: true,
            createdAt: true,
            updatedAt: true,
            lastSequence: true,
          },
        });

      if (existing) {
        return {
          ...existing,
          lastSequence:
            existing.lastSequence.toString(),
        };
      }

      const conversation =
        await tx.staffConversation.create({
          data: {
            conversationKey,
            participants: {
              create: [
                {
                  accountId: senderAccountId,
                  context: senderScope.context,
                  clubId: senderScope.clubId ?? null,
                },
                {
                  accountId: recipientAccountId,
                  context: recipientScope.context,
                  clubId: recipientScope.clubId ?? null,
                },
              ],
            },
          },
          select: {
            id: true,
            createdAt: true,
            updatedAt: true,
            lastSequence: true,
          },
        });

      return {
        ...conversation,
        lastSequence:
          conversation.lastSequence.toString(),
      };
   }, {
  isolationLevel:
    Prisma.TransactionIsolationLevel.ReadCommitted,
});
  }
private async authorizedParticipant(
  tx: Prisma.TransactionClient,
  accountId: string,
  conversationId: string,
  scope: StaffMessagingScope,
) {
  await this.authorization.assertContextAccess(
    tx,
    accountId,
    scope,
  );

  const participant =
    await tx.staffConversationParticipant.findFirst({
      where: {
        conversationId,
        accountId,
        context: scope.context,
        clubId: scope.clubId ?? null,
      },
      select: {
        id: true,
        accountId: true,
        conversationId: true,
        lastReadSequence: true,
      },
    });

  if (!participant) {
    throw new NotFoundException(
      'Conversation not found.',
    );
  }

  return participant;
}
private serializeMessage(message: {
  id: string;
  conversationId: string;
  senderParticipantId: string;
  body: string;
  sequence: bigint;
  createdAt: Date;
}) {
  return {
    ...message,
    sequence: message.sequence.toString(),
  };
}
async sendMessage(
  accountId: string,
  conversationId: string,
  scope: StaffMessagingScope,
  clientMessageId: string,
  body: string,
) {
  const normalizedBody = body.trim();

  if (
    !normalizedBody ||
    body.length > 4000 ||
    body.includes('\u0000')
  ) {
    throw new BadRequestException(
      'Invalid message body.',
    );
  }

  return this.prisma.$transaction(async (tx) => {
    // Verify access before acquiring the lock.
    await this.authorizedParticipant(
      tx,
      accountId,
      conversationId,
      scope,
    );
await this.lockMessagingContexts(tx, [
  {
    accountId,
    scope,
  },
]);
    // Serialize writes within this conversation.
    await tx.$queryRaw`
      SELECT "id"
      FROM "StaffConversation"
      WHERE "id" = ${conversationId}::uuid
      FOR UPDATE
    `;

    // Recheck access after acquiring the lock.
    const participant =
      await this.authorizedParticipant(
        tx,
        accountId,
        conversationId,
        scope,
      );

    // Prevent duplicate messages caused by retries.
    const existing = await tx.staffMessage.findFirst({
      where: {
        conversationId,
        senderParticipantId: participant.id,
        clientMessageId,
      },
    });

    if (existing) {
      if (existing.body !== normalizedBody) {
        throw new ConflictException(
          'Message identifier has already been used.',
        );
      }

      return this.serializeMessage(existing);
    }

    const conversation =
      await tx.staffConversation.update({
        where: {
          id: conversationId,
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

    const message = await tx.staffMessage.create({
      data: {
        conversationId,
        senderParticipantId: participant.id,
        clientMessageId,
        body: normalizedBody,
        sequence: conversation.lastSequence,
      },
    });

    return this.serializeMessage(message);
  }, {
  isolationLevel:
    Prisma.TransactionIsolationLevel.ReadCommitted,
});

}
async listConversations(
  accountId: string,
  scope: StaffMessagingScope,
  page = 1,
  limit = 20,
) {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new BadRequestException(
      'Invalid pagination.',
    );
  }

  return this.prisma.$transaction(async (tx) => {
    await this.authorization.assertContextAccess(
      tx,
      accountId,
      scope,
    );

    const where: Prisma.StaffConversationWhereInput = {
      participants: {
        some: {
          accountId,
          context: scope.context,
          clubId: scope.clubId ?? null,
        },
      },
    };

    const conversations =
      await tx.staffConversation.findMany({
        where,
        orderBy: [
          { updatedAt: 'desc' },
          { id: 'desc' },
        ],
        skip: (page - 1) * limit,
        take: limit + 1,
        select: {
          id: true,
          createdAt: true,
          updatedAt: true,
          lastSequence: true,

          participants: {
            select: {
              id: true,
              accountId: true,
              context: true,
              clubId: true,
              lastReadSequence: true,

              account: {
                select: {
                  universityStudent: {
                    select: {
                      fullName: true,
                    },
                  },
                  supervisorProfile: {
                    select: {
                      fullName: true,
                    },
                  },
                },
              },

              club: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },

          messages: {
            orderBy: {
              sequence: 'desc',
            },
            take: 1,
          },
        },
      });

    const hasMore = conversations.length > limit;

    const items = await Promise.all(
      conversations.slice(0, limit).map(
        async (conversation) => {
          const self = conversation.participants.find(
            (participant) =>
              participant.accountId === accountId,
          );

          const recipient = conversation.participants.find(
            (participant) =>
              participant.accountId !== accountId,
          );

          if (!self || !recipient) {
            throw new ConflictException(
              'Invalid conversation participants.',
            );
          }

          const unreadCount =
            await tx.staffMessage.count({
              where: {
                conversationId: conversation.id,
                senderParticipantId: {
                  not: self.id,
                },
                sequence: {
                  gt: self.lastReadSequence,
                },
              },
            });

          const displayName =
            recipient.account.universityStudent?.fullName ??
            recipient.account.supervisorProfile?.fullName ??
            (
              recipient.context === 'DEANSHIP'
                ? 'Deanship'
                : 'Staff member'
            );

          return {
            id: conversation.id,
            createdAt: conversation.createdAt,
            updatedAt: conversation.updatedAt,
            lastSequence:
              conversation.lastSequence.toString(),
            lastReadSequence:
              self.lastReadSequence.toString(),
            selfParticipantId: self.id,

            recipient: {
              accountId: recipient.accountId,
              participantId: recipient.id,
              context: recipient.context,
              displayName,
              club: recipient.club,
            },

            unreadCount,

            lastMessage: conversation.messages[0]
              ? this.serializeMessage(
                  conversation.messages[0],
                )
              : null,
          };
        },
      ),
    );

    return {
      items,
      page,
      limit,
      hasMore,
    };
  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.RepeatableRead,
  });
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
async listMessages(
  accountId: string,
  conversationId: string,
  scope: StaffMessagingScope,
  beforeSequence?: string,
  limit = 30,
) {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new BadRequestException(
      'Invalid message limit.',
    );
  }

  const before =
    beforeSequence === undefined
      ? undefined
      : this.parseSequence(beforeSequence);

  return this.prisma.$transaction(async (tx) => {
    const participant =
      await this.authorizedParticipant(
        tx,
        accountId,
        conversationId,
        scope,
      );

    const messages =
      await tx.staffMessage.findMany({
        where: {
          conversationId,

          ...(before !== undefined
            ? {
                sequence: {
                  lt: before,
                },
              }
            : {}),
        },

        orderBy: {
          sequence: 'desc',
        },

        take: limit + 1,
      });

    const hasMore = messages.length > limit;

    const selected = messages.slice(0, limit);

    const nextBeforeSequence =
      hasMore && selected.length > 0
        ? selected[
            selected.length - 1
          ].sequence.toString()
        : null;

    return {
      conversationId,
      selfParticipantId: participant.id,
      lastReadSequence:
        participant.lastReadSequence.toString(),

      items: selected
        .reverse()
        .map((message) =>
          this.serializeMessage(message),
        ),

      hasMore,
      nextBeforeSequence,
    };
  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.RepeatableRead,
  });
}
async markRead(
  accountId: string,
  conversationId: string,
  scope: StaffMessagingScope,
  throughSequence: string,
) {
  const requestedSequence =
    this.parseSequence(throughSequence, true);

  return this.prisma.$transaction(async (tx) => {
   await this.authorizedParticipant(
  tx,
  accountId,
  conversationId,
  scope,
);

await this.lockMessagingContexts(tx, [
  {
    accountId,
    scope,
  },
]);

await tx.$queryRaw`
      SELECT "id"
      FROM "StaffConversation"
      WHERE "id" = ${conversationId}::uuid
      FOR UPDATE
    `;

    const participant =
      await this.authorizedParticipant(
        tx,
        accountId,
        conversationId,
        scope,
      );

    const conversation =
      await tx.staffConversation.findUnique({
        where: {
          id: conversationId,
        },
        select: {
          lastSequence: true,
        },
      });

    if (!conversation) {
      throw new NotFoundException(
        'Conversation not found.',
      );
    }

    if (
      requestedSequence >
      conversation.lastSequence
    ) {
      throw new BadRequestException(
        'Read sequence exceeds conversation history.',
      );
    }

    const nextSequence =
      requestedSequence >
      participant.lastReadSequence
        ? requestedSequence
        : participant.lastReadSequence;

    if (
      nextSequence >
      participant.lastReadSequence
    ) {
      await tx.staffConversationParticipant.update({
        where: {
          id: participant.id,
        },
        data: {
          lastReadSequence: nextSequence,
        },
      });
    }

    return {
      conversationId,
      lastReadSequence:
        nextSequence.toString(),
    };
 }, {
  isolationLevel:
    Prisma.TransactionIsolationLevel.ReadCommitted,
});
}
async unreadCount(
  accountId: string,
  scope: StaffMessagingScope,
) {
  return this.prisma.$transaction(async (tx) => {
    await this.authorization.assertContextAccess(
      tx,
      accountId,
      scope,
    );

    const rows = await tx.$queryRaw<
      { unreadCount: bigint }[]
    >`
      SELECT COUNT(m."id") AS "unreadCount"
      FROM "StaffConversationParticipant" p

      INNER JOIN "StaffMessage" m
        ON m."conversationId" =
           p."conversationId"

      WHERE p."accountId" = ${accountId}::uuid

        AND p."context" =
          ${scope.context}::"PrivateMessagingContext"

        AND p."clubId" IS NOT DISTINCT FROM
          ${scope.clubId ?? null}::uuid

        AND m."senderParticipantId" <> p."id"

        AND m."sequence" >
          p."lastReadSequence"
    `;

    return {
      unreadCount: Number(
        rows[0]?.unreadCount ?? 0n,
      ),
    };
  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.RepeatableRead,
  });
}

}