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
  ConversationQueryDto,
  MessagingContextDto,
  MessagingSide,
  MessageQueryDto,
  SendMessageDto,
} from './dto/messages.dto';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  lockMembershipClub,
} from '../../shared/membership/membership-lock';

type Transaction = Prisma.TransactionClient;

@Injectable()
export class MessagesService {
constructor(
  private readonly prisma: PrismaService,
  private readonly clubAdminAssignments:
    ClubAdminAssignmentsService,
) {}
  private async assertActiveAccount(
    tx: Transaction,
    accountId: string,
  ) {
    const account = await tx.account.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!account || account.status !== 'ACTIVE') {
      throw new ForbiddenException('Account is not active.');
    }

    return account;
  }

 private async authorizedScope(
  tx: Transaction,
  accountId: string,
  context: MessagingContextDto,
): Promise<Prisma.ClubConversationWhereInput> {
  const account = await this.assertActiveAccount(
    tx,
    accountId,
  );

  if (context.side === MessagingSide.STUDENT) {
    if (account.role !== 'STUDENT') {
      throw new ForbiddenException(
        'Student access required.',
      );
    }

    if (context.clubId) {
      throw new BadRequestException(
        'Club scope is not required in student mode.',
      );
    }

    return {
      studentAccountId: accountId,
    };
  }

  if (
    context.side !== MessagingSide.CLUB ||
    !context.clubId
  ) {
    throw new BadRequestException(
      'Club messaging scope is required.',
    );
  }

  await this.clubAdminAssignments.assertCanManageClub(
    context.clubId,
    accountId,
    tx,
  );

  return {
    clubId: context.clubId,
  };
}

  private async authorizedConversation(
    tx: Transaction,
    accountId: string,
    conversationId: string,
    context: MessagingContextDto,
  ) {
    const scope = await this.authorizedScope(
      tx,
      accountId,
      context,
    );

    const conversation = await tx.clubConversation.findFirst({
  where: {
    id: conversationId,
    ...scope,
  },
  include: {
    club: {
      select: {
        id: true,
        name: true,
        status: true,
      },
    },
    student: {
      select: {
        universityStudent: {
          select: {
            fullName: true,
          },
        },
      },
    },
  },
});

    if (!conversation) {
      throw new NotFoundException('Conversation not found.');
    }

    return conversation;
  }

  private async lockConversation(
    tx: Transaction,
    conversationId: string,
  ) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "ClubConversation"
      WHERE "id" = ${conversationId}::uuid
      FOR UPDATE
    `;
  }

  private async lockMessagingAccount(
  tx: Transaction,
  accountId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id"
    FROM "Account"
    WHERE "id" = ${accountId}::uuid
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new ForbiddenException(
      'Account is not available.',
    );
  }
}

private async lockMessagingWrite(
  tx: Transaction,
  accountId: string,
  conversationId: string,
  clubId: string,
  context: MessagingContextDto,
): Promise<void> {
  // Coordinate with existing club lifecycle operations.
  await lockMembershipClub(tx, clubId);

  // Serialize writes to this conversation.
  await this.lockConversation(
    tx,
    conversationId,
  );

  // Coordinate with account disabling.
  await this.lockMessagingAccount(
    tx,
    accountId,
  );

  if (context.side === MessagingSide.CLUB) {
    // Coordinate with administrator assignment revocation.
    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "ClubAdminAssignment"
      WHERE "clubId" = ${clubId}::uuid
        AND "accountId" = ${accountId}::uuid
        AND "revokedAt" IS NULL
      ORDER BY "id"
      FOR UPDATE
    `;
  }
}

  private parseSequence(value: string): bigint {
    if (!/^(0|[1-9]\d{0,18})$/.test(value)) {
      throw new BadRequestException('Invalid message sequence.');
    }

    const sequence = BigInt(value);

    if (sequence > 9223372036854775807n) {
      throw new BadRequestException('Invalid message sequence.');
    }

    return sequence;
  }

  private incomingSide(side: MessagingSide) {
    return side === MessagingSide.STUDENT
      ? ('CLUB' as const)
      : ('STUDENT' as const);
  }

  private serializeMessage(
    message: {
      id: string;
      conversationId: string;
      senderAccountId: string;
      side: string;
      body: string;
      sequence: bigint;
      createdAt: Date;
    },
    viewerSide: MessagingSide,
  ) {
    return {
      id: message.id,
      conversationId: message.conversationId,
      side: message.side,
      body: message.body,
      sequence: message.sequence.toString(),
      createdAt: message.createdAt,
      ...(viewerSide === MessagingSide.CLUB
        ? { senderAccountId: message.senderAccountId }
        : {}),
    };
  }

 async createConversation(
  accountId: string,
  clubId: string,
) {
  return this.prisma.$transaction(async (tx) => {
    // Reject unauthorized accounts before acquiring locks.
    const initialAccount =
      await this.assertActiveAccount(
        tx,
        accountId,
      );

    if (initialAccount.role !== 'STUDENT') {
      throw new ForbiddenException(
        'Only students can initiate conversations.',
      );
    }

    // Serialize creation against club archival and
    // concurrent creation requests for this club.
    await lockMembershipClub(
      tx,
      clubId,
    );

    await this.lockMessagingAccount(
      tx,
      accountId,
    );

    // Revalidate after acquiring locks.
    const account = await this.assertActiveAccount(
      tx,
      accountId,
    );

    if (account.role !== 'STUDENT') {
      throw new ForbiddenException(
        'Only students can initiate conversations.',
      );
    }

    const club = await tx.club.findUnique({
      where: {
        id: clubId,
      },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    if (!club) {
      throw new NotFoundException(
        'Club not found.',
      );
    }

    if (club.status !== 'ACTIVE') {
      throw new ConflictException(
        'Club is not active.',
      );
    }

    const existing =
      await tx.clubConversation.findUnique({
        where: {
          studentAccountId_clubId: {
            studentAccountId: accountId,
            clubId,
          },
        },
      });

    const conversation =
      existing ??
      await tx.clubConversation.create({
        data: {
          studentAccountId: accountId,
          clubId,
        },
      });

    return {
      id: conversation.id,
      club,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      lastSequence:
        conversation.lastSequence.toString(),
    };
  }, {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
  });
}

  async listConversations(
    accountId: string,
    query: ConversationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    return this.prisma.$transaction(async (tx) => {
      const scope = await this.authorizedScope(
        tx,
        accountId,
        query,
      );

      const where: Prisma.ClubConversationWhereInput = {
        ...scope,
        ...(query.side === MessagingSide.CLUB
          ? {
              messages: {
                some: { side: 'STUDENT' },
              },
            }
          : {}),
      };

      const total = await tx.clubConversation.count({
        where,
      });

      const conversations = await tx.clubConversation.findMany({
  where,
  orderBy: [
    { updatedAt: 'desc' },
    { id: 'desc' },
  ],
  skip: (page - 1) * limit,
  take: limit,
  include: {
    club: {
      select: {
        id: true,
        name: true,
        status: true,
      },
    },
    student: {
      select: {
        universityStudent: {
          select: {
            fullName: true,
          },
        },
      },
    },
    messages: {
      orderBy: { sequence: 'desc' },
      take: 1,
    },
    readStates: {
      where: {
        accountId,
        side: query.side,
      },
    },
  },
});

      const items = await Promise.all(
        conversations.map(async (conversation) => {
          const cursor =
            conversation.readStates[0]?.lastReadSequence ?? 0n;

          const unreadCount = await tx.clubMessage.count({
            where: {
              conversationId: conversation.id,
              side: this.incomingSide(query.side),
              sequence: { gt: cursor },
            },
          });

          return {
            id: conversation.id,
            club: conversation.club,
            createdAt: conversation.createdAt,
            updatedAt: conversation.updatedAt,
            lastSequence: conversation.lastSequence.toString(),
            lastReadSequence: cursor.toString(),
            unreadCount,
            readOnly: conversation.club.status !== 'ACTIVE',
            lastMessage: conversation.messages[0]
              ? this.serializeMessage(
                  conversation.messages[0],
                  query.side,
                )
              : null,
           ...(query.side === MessagingSide.CLUB
  ? {
      studentAccountId:
        conversation.studentAccountId,

      studentDisplayName:
        conversation.student.universityStudent
          ?.fullName ?? null,
    }
  : {}),
          };
        }),
      );

      return {
        items,
        total,
        page,
        limit,
        hasMore: page * limit < total,
      };
    });
  }

  async listMessages(
    accountId: string,
    conversationId: string,
    query: MessageQueryDto,
  ) {
    const limit = query.limit ?? 30;

    return this.prisma.$transaction(async (tx) => {
      const conversation = await this.authorizedConversation(
        tx,
        accountId,
        conversationId,
        query,
      );

      const messages = await tx.clubMessage.findMany({
        where: {
          conversationId,
          ...(query.beforeSequence
            ? {
                sequence: {
                  lt: this.parseSequence(query.beforeSequence),
                },
              }
            : {}),
        },
        orderBy: { sequence: 'desc' },
        take: limit + 1,
      });

      const hasMore = messages.length > limit;
      const selected = messages.slice(0, limit);

      return {
  conversationId,
  club: conversation.club,

  ...(query.side === MessagingSide.CLUB
    ? {
        studentAccountId:
          conversation.studentAccountId,

        studentDisplayName:
          conversation.student.universityStudent
            ?.fullName ?? null,
      }
    : {}),
        readOnly: conversation.club.status !== 'ACTIVE',
        items: selected
          .map((message) =>
            this.serializeMessage(message, query.side),
          )
          .reverse(),
        hasMore,
        nextBeforeSequence:
          hasMore && selected.length
            ? selected[selected.length - 1].sequence.toString()
            : null,
      };
    });
  }

  async sendMessage(
    accountId: string,
    conversationId: string,
    dto: SendMessageDto,
  ) {
   const body = dto.body.trim();

if (
  !body ||
  body.includes('\u0000') ||
  Array.from(body).length > 4000
) {
  throw new BadRequestException('Invalid message body.');
}

    return this.prisma.$transaction(async (tx) => {
     const initial = await this.authorizedConversation(
  tx,
  accountId,
  conversationId,
  dto,
);

await this.lockMessagingWrite(
  tx,
  accountId,
  conversationId,
  initial.clubId,
  dto,
);

const conversation = await this.authorizedConversation(
  tx,
  accountId,
  conversationId,
  dto,
);

      const existing = await tx.clubMessage.findFirst({
        where: {
          conversationId,
          senderAccountId: accountId,
          clientMessageId: dto.clientMessageId,
        },
      });

      if (existing) {
        if (
          existing.body !== body ||
          existing.side !== dto.side
        ) {
          throw new ConflictException(
            'Message identifier has already been used.',
          );
        }

        return this.serializeMessage(existing, dto.side);
      }

      if (conversation.club.status !== 'ACTIVE') {
        throw new ConflictException(
          'Archived club conversations are read-only.',
        );
      }

      if (dto.side === MessagingSide.CLUB) {
        const studentMessage = await tx.clubMessage.findFirst({
          where: {
            conversationId,
            side: 'STUDENT',
          },
          select: { id: true },
        });

        if (!studentMessage) {
          throw new ForbiddenException(
            'The student must initiate the conversation.',
          );
        }
      }
      if (conversation.lastSequence >= 9223372036854775807n) {
  throw new ConflictException(
    'Conversation message sequence limit reached.',
  );
}

      const updated = await tx.clubConversation.update({
        where: { id: conversationId },
        data: {
          lastSequence: { increment: 1 },
        },
        select: { lastSequence: true },
      });

      const message = await tx.clubMessage.create({
        data: {
          conversationId,
          senderAccountId: accountId,
          clientMessageId: dto.clientMessageId,
          side: dto.side,
          body,
          sequence: updated.lastSequence,
        },
      });

      return this.serializeMessage(message, dto.side);
    });
  }

  async markRead(
    accountId: string,
    conversationId: string,
    context: MessagingContextDto,
    throughSequence: string,
  ) {
    const requested = this.parseSequence(throughSequence);

    return this.prisma.$transaction(async (tx) => {
     const initial = await this.authorizedConversation(
  tx,
  accountId,
  conversationId,
  context,
);

await this.lockMessagingWrite(
  tx,
  accountId,
  conversationId,
  initial.clubId,
  context,
);

const conversation = await this.authorizedConversation(
  tx,
  accountId,
  conversationId,
  context,
);

      if (requested > conversation.lastSequence) {
        throw new BadRequestException(
          'Read sequence exceeds conversation history.',
        );
      }

     const previous =
  await tx.clubConversationReadState.findUnique({
    where: {
      conversationId_accountId_side: {
        conversationId,
        accountId,
        side: context.side,
      },
    },
  });

      const previousSequence =
        previous?.lastReadSequence ?? 0n;

      const next =
        requested > previousSequence
          ? requested
          : previousSequence;

     await tx.clubConversationReadState.upsert({
  where: {
    conversationId_accountId_side: {
      conversationId,
      accountId,
      side: context.side,
    },
  },
  create: {
    conversationId,
    accountId,
    side: context.side,
    lastReadSequence: next,
  },
  update: {
    lastReadSequence: next,
  },
});

      return {
        conversationId,
        lastReadSequence: next.toString(),
      };
    });
  }

  async unreadCount(
    accountId: string,
    context: MessagingContextDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorizedScope(tx, accountId, context);

      const incoming = this.incomingSide(context.side);

      const rows =
        context.side === MessagingSide.STUDENT
          ? await tx.$queryRaw<{ count: bigint }[]>`
              SELECT COUNT(*) AS "count"
              FROM "ClubMessage" m
              JOIN "ClubConversation" c
                ON c."id" = m."conversationId"
             LEFT JOIN "ClubConversationReadState" r
            ON r."conversationId" = c."id"
            AND r."accountId" = ${accountId}::uuid
            AND r."side" = ${context.side}::"ClubMessageSide"
              WHERE c."studentAccountId" = ${accountId}::uuid
                AND m."side" = ${incoming}::"ClubMessageSide"
                AND m."sequence" >
                    COALESCE(r."lastReadSequence", 0)
            `
          : await tx.$queryRaw<{ count: bigint }[]>`
              SELECT COUNT(*) AS "count"
              FROM "ClubMessage" m
              JOIN "ClubConversation" c
                ON c."id" = m."conversationId"
             LEFT JOIN "ClubConversationReadState" r
            ON r."conversationId" = c."id"
            AND r."accountId" = ${accountId}::uuid
            AND r."side" = ${context.side}::"ClubMessageSide"
              WHERE c."clubId" = ${context.clubId}::uuid
                AND m."side" = ${incoming}::"ClubMessageSide"
                AND m."sequence" >
                    COALESCE(r."lastReadSequence", 0)
            `;

      return {
        unreadCount: Number(rows[0]?.count ?? 0n),
      };
    });
  }
}