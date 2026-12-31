import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import type {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import type {
  ClubGroupMessagingAuthorizationService,
  AuthorizedClubGroupAccess,
} from './club-group-messaging-authorization.service';

import {
  ClubGroupMessagingService,
} from './club-group-messaging.service';

describe('ClubGroupMessagingService', () => {
  const accountId = 'account-1';
  const clubId = 'club-1';
  const conversationId = 'conversation-1';
  const clientMessageId = 'message-client-1';

  const now = new Date('2026-12-31T10:00:00Z');

  const studentAccess: AuthorizedClubGroupAccess = {
    accountId,
    clubId,
    context: 'STUDENT',
    membershipPeriods: [
      {
        activatedAt: new Date('2026-12-01'),
        expiresAt: new Date('2027-06-01'),
      },
    ],
  };

  const adminAccess: AuthorizedClubGroupAccess = {
    ...studentAccess,
    context: 'CLUB_ADMIN',
    membershipPeriods: [],
  };

  const conversation = {
    id: conversationId,
    clubId,
    mode: 'EVERYONE',
    lastSequence: 5n,
  };

  const message = {
    id: 'message-1',
    conversationId,
    senderAccountId: accountId,
    clientMessageId,
    body: 'Hello',
    sequence: 6n,
    createdAt: now,
  };

  const historyFilter = {
    OR: [
      {
        createdAt: {
          gte: studentAccess.membershipPeriods[0].activatedAt,
          lt: studentAccess.membershipPeriods[0].expiresAt,
        },
      },
    ],
  };

  const authorization = {
    assertAccess: jest.fn(),
    assertCanSend: jest.fn(),
    assertCanChangeMode: jest.fn(),
    buildHistoryFilter: jest.fn(),
  };

  const tx = {
    $queryRaw: jest.fn(),

    account: {
      findUnique: jest.fn(),
       findMany: jest.fn(),
    },

    club: {
      findMany: jest.fn(),
    },

    clubAdminAssignment: {
      findMany: jest.fn(),
    },

    clubGroupConversation: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },

    clubGroupMessage: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      count: jest.fn(),
    },

    clubGroupReadState: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };

  const prisma = {
    $transaction: jest.fn(),
  };

  let service: ClubGroupMessagingService;

  beforeEach(() => {
  jest.resetAllMocks();

  tx.account.findMany = jest.fn().mockResolvedValue([]);

    prisma.$transaction.mockImplementation(
      async (callback) => callback(tx),
    );

    tx.$queryRaw.mockResolvedValue([
      {
        id: accountId,
        now,
      },
    ]);

    authorization.assertAccess.mockImplementation(
      async (_tx, _accountId, _clubId, context) =>
        context === 'CLUB_ADMIN'
          ? adminAccess
          : studentAccess,
    );

    authorization.buildHistoryFilter.mockImplementation(
      (access) =>
        access.context === 'CLUB_ADMIN'
          ? {}
          : historyFilter,
    );

    tx.account.findUnique.mockResolvedValue({
      role: 'STUDENT',
      status: 'ACTIVE',
      universityStudentId: 'student-1',
    });

    tx.club.findMany.mockResolvedValue([
      {
        id: clubId,
        name: 'Engineering Club',
      },
    ]);

    tx.clubAdminAssignment.findMany.mockResolvedValue([
      {
        club: {
          id: clubId,
          name: 'Engineering Club',
        },
      },
    ]);

    tx.clubGroupConversation.upsert
      .mockResolvedValue(conversation);

    tx.clubGroupConversation.findUnique
      .mockResolvedValue(conversation);

    tx.clubGroupConversation.findUniqueOrThrow
      .mockResolvedValue(conversation);

    tx.clubGroupConversation.update
      .mockResolvedValue({
        ...conversation,
        lastSequence: 6n,
      });

    tx.clubGroupMessage.findUnique
      .mockResolvedValue(null);

    tx.clubGroupMessage.findFirst
      .mockResolvedValue(message);

    tx.clubGroupMessage.findMany
      .mockResolvedValue([message]);

    tx.clubGroupMessage.create
      .mockResolvedValue(message);

    tx.clubGroupMessage.count
      .mockResolvedValue(2);

    tx.clubGroupReadState.findUnique
      .mockResolvedValue({
        lastReadSequence: 3n,
      });

    tx.clubGroupReadState.upsert
      .mockResolvedValue({});

    service = new ClubGroupMessagingService(
      prisma as unknown as PrismaService,
      authorization as unknown as
        ClubGroupMessagingAuthorizationService,
    );
  });

  function send(body = 'Hello') {
    return service.sendMessage(
      accountId,
      clubId,
      'STUDENT',
      clientMessageId,
      body,
    );
  }

  function read(sequence = '6') {
    return service.markRead(
      accountId,
      clubId,
      'STUDENT',
      sequence,
    );
  }

  describe('sending messages', () => {
    it('creates a message with the next sequence', async () => {
      const result = await send();

      expect(result.sequence).toBe('6');

      expect(tx.clubGroupConversation.update)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            data: {
              lastSequence: {
                increment: 1,
              },
            },
          }),
        );

      expect(tx.clubGroupMessage.create)
        .toHaveBeenCalledWith({
          data: {
            conversationId,
            senderAccountId: accountId,
            clientMessageId,
            body: 'Hello',
            sequence: 6n,
            createdAt: now,
          },
        });
    });

    it('trims message content', async () => {
      await send('  Hello  ');

      expect(tx.clubGroupMessage.create)
        .toHaveBeenCalledWith({
          data: expect.objectContaining({
            body: 'Hello',
          }),
        });
    });

    it.each([
      '',
      '   ',
      'x'.repeat(4001),
      'Hello\u0000',
    ])('rejects invalid message content', async (body) => {
      await expect(send(body))
        .rejects.toBeInstanceOf(BadRequestException);

      expect(tx.clubGroupMessage.create)
        .not.toHaveBeenCalled();
    });

    it('returns an existing identical message without duplicating it', async () => {
      tx.clubGroupMessage.findUnique
        .mockResolvedValue(message);

      const result = await send();

      expect(result.id).toBe(message.id);

      expect(tx.clubGroupMessage.create)
        .not.toHaveBeenCalled();

      expect(tx.clubGroupConversation.update)
        .not.toHaveBeenCalled();
    });

    it('rejects reuse of a client message ID with different content', async () => {
      tx.clubGroupMessage.findUnique
        .mockResolvedValue({
          ...message,
          body: 'Different content',
        });

      await expect(send())
        .rejects.toBeInstanceOf(ConflictException);

      expect(tx.clubGroupMessage.create)
        .not.toHaveBeenCalled();
    });

    it('does not return an existing message outside visible history', async () => {
      tx.clubGroupMessage.findUnique
        .mockResolvedValue(message);

      tx.clubGroupMessage.findFirst
        .mockResolvedValue(null);

      await expect(send())
        .rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects sending when group mode prohibits it', async () => {
      authorization.assertCanSend.mockImplementation(
        () => {
          throw new ForbiddenException();
        },
      );

      await expect(send())
        .rejects.toBeInstanceOf(ForbiddenException);

      expect(tx.clubGroupMessage.create)
        .not.toHaveBeenCalled();
    });

    it('rejects authorization lost during locking', async () => {
      authorization.assertAccess
        .mockResolvedValueOnce(studentAccess)
        .mockRejectedValueOnce(
          new ForbiddenException(),
        );

      await expect(send())
        .rejects.toBeInstanceOf(ForbiddenException);

      expect(tx.clubGroupMessage.create)
        .not.toHaveBeenCalled();
    });

    it('revalidates access using authoritative time', async () => {
      await send();

      expect(authorization.assertAccess)
        .toHaveBeenLastCalledWith(
          tx,
          accountId,
          clubId,
          'STUDENT',
          now,
        );
    });
  });

  describe('conversation visibility', () => {
    it('returns the latest visible message', async () => {
      const result = await service.getConversation(
        accountId,
        clubId,
        'STUDENT',
      );

      expect(result.lastMessage?.sequence)
        .toBe('6');

      expect(result.unreadCount).toBe(2);

      expect(tx.clubGroupMessage.findFirst)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              conversationId,
              ...historyFilter,
            },
          }),
        );
    });

    it('returns no latest message for empty history', async () => {
      tx.clubGroupMessage.findFirst
        .mockResolvedValue(null);

      const result = await service.getConversation(
        accountId,
        clubId,
        'STUDENT',
      );

      expect(result.lastMessage).toBeNull();
      expect(result.lastSequence).toBe('0');
    });

    it('returns read-only student access in ADMINS_ONLY mode', async () => {
      tx.clubGroupConversation.upsert
        .mockResolvedValue({
          ...conversation,
          mode: 'ADMINS_ONLY',
        });

      const result = await service.getConversation(
        accountId,
        clubId,
        'STUDENT',
      );

      expect(result.canSend).toBe(false);
      expect(result.canChangeMode).toBe(false);
    });

    it('allows administrative controls in admin context', async () => {
      const result = await service.getConversation(
        accountId,
        clubId,
        'CLUB_ADMIN',
      );

      expect(result.canSend).toBe(true);
      expect(result.canChangeMode).toBe(true);
    });
  });

  describe('message pagination', () => {
    it('applies membership history restrictions', async () => {
      await service.listMessages(
        accountId,
        clubId,
        'STUDENT',
        '10',
        20,
      );

      expect(tx.clubGroupMessage.findMany)
        .toHaveBeenCalledWith({
          where: {
            conversationId,
            sequence: {
              lt: 10n,
            },
            ...historyFilter,
          },

          orderBy: {
            sequence: 'desc',
          },

          take: 21,
        });
    });

    it('returns messages in ascending display order', async () => {
      tx.clubGroupMessage.findMany
        .mockResolvedValue([
          { ...message, sequence: 6n },
          { ...message, sequence: 5n },
          { ...message, sequence: 4n },
        ]);

      const result = await service.listMessages(
        accountId,
        clubId,
        'STUDENT',
        undefined,
        2,
      );

      expect(
        result.items.map((item) => item.sequence),
      ).toEqual(['5', '6']);

      expect(result.hasMore).toBe(true);
      expect(result.nextBeforeSequence).toBe('5');
    });

    it.each([0, -1, 101, 1.5])(
      'rejects invalid page size %s',
      async (limit) => {
        await expect(
          service.listMessages(
            accountId,
            clubId,
            'STUDENT',
            undefined,
            limit,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );

    it.each([
      '0',
      '-1',
      'abc',
      '1.5',
      '9223372036854775808',
    ])('rejects invalid pagination cursor %s', async (cursor) => {
      await expect(
        service.listMessages(
          accountId,
          clubId,
          'STUDENT',
          cursor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('read state and unread counts', () => {
    it('advances the read cursor', async () => {
      const result = await read();

      expect(result.lastReadSequence).toBe('6');

      expect(tx.clubGroupReadState.upsert)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            update: {
              lastReadSequence: 6n,
            },
          }),
        );
    });

    it('never moves the read cursor backwards', async () => {
      const result = await read('2');

      expect(result.lastReadSequence).toBe('3');

      expect(tx.clubGroupReadState.upsert)
        .not.toHaveBeenCalled();
    });

    it('rejects marking an invisible message as read', async () => {
      tx.clubGroupMessage.findFirst
        .mockResolvedValue(null);

      await expect(read())
        .rejects.toBeInstanceOf(BadRequestException);

      expect(tx.clubGroupReadState.upsert)
        .not.toHaveBeenCalled();
    });

    it.each([
      'STUDENT',
      'CLUB_ADMIN',
    ] as const)('isolates read state in %s context', async (context) => {
      await service.markRead(
        accountId,
        clubId,
        context,
        '6',
      );

      expect(tx.clubGroupReadState.upsert)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              conversationId_accountId_context: {
                conversationId,
                accountId,
                context,
              },
            },
          }),
        );
    });

    it('counts only visible unread messages from other accounts', async () => {
      const result = await service.unreadCount(
        accountId,
        clubId,
        'STUDENT',
      );

      expect(result.unreadCount).toBe(2);

      expect(tx.clubGroupMessage.count)
        .toHaveBeenCalledWith({
          where: {
            conversationId,
            senderAccountId: {
              not: accountId,
            },
            sequence: {
              gt: 3n,
            },
            ...historyFilter,
          },
        });
    });

    it('returns zero when no conversation exists', async () => {
      tx.clubGroupConversation.findUnique
        .mockResolvedValue(null);

      await expect(
        service.unreadCount(
          accountId,
          clubId,
          'STUDENT',
        ),
      ).resolves.toEqual({
        unreadCount: 0,
      });
    });
  });

  describe('group mode', () => {
    it('allows authorized administrators to change mode', async () => {
      await service.updateMode(
        accountId,
        clubId,
        'CLUB_ADMIN',
        'ADMINS_ONLY',
      );

      expect(tx.clubGroupConversation.update)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            data: {
              mode: 'ADMINS_ONLY',
            },
          }),
        );
    });

    it('rejects unauthorized mode changes', async () => {
      authorization.assertCanChangeMode
        .mockImplementation(() => {
          throw new ForbiddenException();
        });

      await expect(
        service.updateMode(
          accountId,
          clubId,
          'STUDENT',
          'EVERYONE',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(tx.clubGroupConversation.update)
        .not.toHaveBeenCalled();
    });
  });

  describe('automatic group discovery', () => {
    it('returns eligible student groups', async () => {
      const result = await service.listGroups(
        accountId,
        'STUDENT',
      );

      expect(result.items).toHaveLength(1);
      expect(result.items[0].club.id).toBe(clubId);
      expect(result.unreadCount).toBe(2);
    });

    it('returns eligible administrator groups', async () => {
      const result = await service.listGroups(
        accountId,
        'CLUB_ADMIN',
      );

      expect(result.items).toHaveLength(1);
      expect(result.items[0].context)
        .toBe('CLUB_ADMIN');
    });

    it('returns an empty inbox without eligible memberships', async () => {
      tx.club.findMany.mockResolvedValue([]);

      await expect(
        service.listGroups(accountId, 'STUDENT'),
      ).resolves.toEqual({
        items: [],
        unreadCount: 0,
      });
    });

    it('excludes groups whose authorization has been lost', async () => {
      authorization.assertAccess
        .mockRejectedValue(
          new ForbiddenException(),
        );

      await expect(
        service.listGroups(accountId, 'STUDENT'),
      ).resolves.toEqual({
        items: [],
        unreadCount: 0,
      });
    });

    it('rejects disabled accounts', async () => {
      tx.account.findUnique.mockResolvedValue({
        role: 'STUDENT',
        status: 'DISABLED',
        universityStudentId: 'student-1',
      });

      await expect(
        service.listGroups(accountId, 'STUDENT'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});