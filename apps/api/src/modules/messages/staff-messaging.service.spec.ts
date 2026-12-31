import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import type {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  StaffMessagingAuthorizationService,
  StaffMessagingScope,
} from './staff-messaging-authorization.service';

import {
  StaffMessagingService,
} from './staff-messaging.service';

describe('StaffMessagingService', () => {
  const studentId =
    '00000000-0000-4000-8000-000000000001';

  const adminId =
    '00000000-0000-4000-8000-000000000002';

  const clubId =
    '00000000-0000-4000-8000-000000000003';

  const conversationId =
    '00000000-0000-4000-8000-000000000004';

  const participantId =
    '00000000-0000-4000-8000-000000000005';

  const clientMessageId =
    '00000000-0000-4000-8000-000000000006';

  const studentScope: StaffMessagingScope = {
    context: 'STUDENT',
  };

  const adminScope: StaffMessagingScope = {
    context: 'CLUB_ADMIN',
    clubId,
  };

  const now = new Date();

  const conversation = {
    id: conversationId,
    createdAt: now,
    updatedAt: now,
    lastSequence: 5n,
  };

  const participant = {
    id: participantId,
    accountId: studentId,
    conversationId,
    lastReadSequence: 2n,
  };

  const message = {
    id: 'message-a',
    conversationId,
    senderParticipantId: participantId,
    clientMessageId,
    body: 'Hello',
    sequence: 6n,
    createdAt: now,
  };

  const tx = {
    $queryRaw: jest.fn(),

    staffConversation: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },

    staffConversationParticipant: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },

    staffMessage: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      count: jest.fn(),
    },
  };

  const transaction = jest.fn();

  const prisma = {
    $transaction: transaction,
  } as unknown as PrismaService;

  const assertContextAccess = jest.fn();

  const assertStaffRecipientAccess = jest.fn();

  const authorization = {
    assertContextAccess,
    assertStaffRecipientAccess,
  } as unknown as StaffMessagingAuthorizationService;

  let service: StaffMessagingService;

  beforeEach(() => {
    jest.resetAllMocks();

    transaction.mockImplementation(
      async (callback) => callback(tx),
    );

    assertContextAccess.mockResolvedValue(undefined);

    assertStaffRecipientAccess.mockResolvedValue(
      undefined,
    );

   tx.$queryRaw.mockResolvedValue([
  {
    id: studentId,
  },
]);

    tx.staffConversation.findUnique
      .mockResolvedValue(conversation);

    tx.staffConversation.create
      .mockResolvedValue(conversation);

    tx.staffConversation.update
      .mockResolvedValue({
        ...conversation,
        lastSequence: 6n,
      });

    tx.staffConversationParticipant.findFirst
      .mockResolvedValue(participant);

    tx.staffMessage.findUnique
      .mockResolvedValue(null);

    tx.staffMessage.findFirst
      .mockResolvedValue(null);

    tx.staffMessage.create
      .mockResolvedValue(message);

    tx.staffMessage.findMany
      .mockResolvedValue([]);

    tx.staffConversation.findMany
      .mockResolvedValue([]);

    tx.staffMessage.count.mockResolvedValue(0);

    service = new StaffMessagingService(
      prisma,
      authorization,
    );
  });

  describe('conversation creation', () => {
    it('validates both participants before creation', async () => {
      await service.createConversation(
        adminId,
        adminScope,
        studentId,
        studentScope,
      );

      expect(assertStaffRecipientAccess)
        .toHaveBeenCalledWith(
          tx,
          adminId,
          adminScope,
          studentId,
          studentScope,
        );
    });

    it('rejects unauthorized conversation creation', async () => {
      assertStaffRecipientAccess.mockRejectedValue(
        new ForbiddenException(),
      );

      await expect(
        service.createConversation(
          studentId,
          studentScope,
          adminId,
          adminScope,
        ),
      ).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      expect(tx.staffConversation.create)
        .not.toHaveBeenCalled();
    });

    it('returns an existing conversation without duplication', async () => {
      const result = await service.createConversation(
        adminId,
        adminScope,
        studentId,
        studentScope,
      );

      expect(result.id).toBe(conversationId);

      expect(result.lastSequence).toBe('5');

      expect(tx.staffConversation.create)
        .not.toHaveBeenCalled();
    });

    it('creates a conversation when none exists', async () => {
      tx.staffConversation.findUnique
        .mockResolvedValue(null);

      await service.createConversation(
        adminId,
        adminScope,
        studentId,
        studentScope,
      );

      expect(tx.staffConversation.create)
        .toHaveBeenCalledTimes(1);
    });
  });

  describe('message sending', () => {
    it('allows an authorized student to reply', async () => {
      const result = await service.sendMessage(
        studentId,
        conversationId,
        studentScope,
        clientMessageId,
        'Hello',
      );

      expect(result.body).toBe('Hello');

      expect(result.sequence).toBe('6');

      expect(tx.staffMessage.create)
        .toHaveBeenCalledTimes(1);
    });

    it.each([
      '',
      '   ',
      '\n\t',
      'Hello\u0000',
      'a'.repeat(4001),
    ])(
      'rejects invalid message content',
      async (body) => {
        await expect(
          service.sendMessage(
            studentId,
            conversationId,
            studentScope,
            clientMessageId,
            body,
          ),
        ).rejects.toBeInstanceOf(
          BadRequestException,
        );

        expect(tx.staffMessage.create)
          .not.toHaveBeenCalled();
      },
    );

    it('rejects access by a nonparticipant', async () => {
      tx.staffConversationParticipant.findFirst
        .mockResolvedValue(null);

      await expect(
        service.sendMessage(
          studentId,
          conversationId,
          studentScope,
          clientMessageId,
          'Hello',
        ),
      ).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(tx.staffMessage.create)
        .not.toHaveBeenCalled();
    });

    it('rejects an unauthorized messaging context', async () => {
      assertContextAccess.mockRejectedValue(
        new ForbiddenException(),
      );

      await expect(
        service.sendMessage(
          studentId,
          conversationId,
          adminScope,
          clientMessageId,
          'Hello',
        ),
      ).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('returns the existing message on an identical retry', async () => {
      tx.staffMessage.findUnique
        .mockResolvedValue(message);

      tx.staffMessage.findFirst
        .mockResolvedValue(message);

      const result = await service.sendMessage(
        studentId,
        conversationId,
        studentScope,
        clientMessageId,
        'Hello',
      );

      expect(result.id).toBe(message.id);

      expect(tx.staffMessage.create)
        .not.toHaveBeenCalled();

      expect(tx.staffConversation.update)
        .not.toHaveBeenCalled();
    });

    it('rejects reuse of a message ID with different content', async () => {
      tx.staffMessage.findUnique
        .mockResolvedValue(message);

      tx.staffMessage.findFirst
        .mockResolvedValue(message);

      await expect(
        service.sendMessage(
          studentId,
          conversationId,
          studentScope,
          clientMessageId,
          'Different message',
        ),
      ).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(tx.staffMessage.create)
        .not.toHaveBeenCalled();
    });
  });

  describe('message history', () => {
    it('rejects history access by a nonparticipant', async () => {
      tx.staffConversationParticipant.findFirst
        .mockResolvedValue(null);

      await expect(
        service.listMessages(
          studentId,
          conversationId,
          studentScope,
        ),
      ).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns messages in ascending sequence order', async () => {
      tx.staffMessage.findMany.mockResolvedValue([
        {
          ...message,
          sequence: 6n,
        },
        {
          ...message,
          sequence: 5n,
        },
      ]);

      const result = await service.listMessages(
        studentId,
        conversationId,
        studentScope,
      );

      expect(
        result.items.map(
          (item) => item.sequence,
        ),
      ).toEqual(['5', '6']);
    });

    it.each([
      '0',
      '-1',
      'abc',
      '1.5',
      '9223372036854775808',
    ])(
      'rejects invalid history cursor %s',
      async (cursor) => {
        await expect(
          service.listMessages(
            studentId,
            conversationId,
            studentScope,
            cursor,
          ),
        ).rejects.toBeInstanceOf(
          BadRequestException,
        );
      },
    );
  });

  describe('read states and context isolation', () => {
    it('rejects a read cursor beyond the latest message', async () => {
      await expect(
        service.markRead(
          studentId,
          conversationId,
          studentScope,
          '6',
        ),
      ).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(
        tx.staffConversationParticipant.update,
      ).not.toHaveBeenCalled();
    });

    it('does not move the read cursor backwards', async () => {
      const result = await service.markRead(
        studentId,
        conversationId,
        studentScope,
        '1',
      );

      expect(result.lastReadSequence).toBe('2');

      expect(
        tx.staffConversationParticipant.update,
      ).not.toHaveBeenCalled();
    });

    it('rejects read updates by a nonparticipant', async () => {
      tx.staffConversationParticipant.findFirst
        .mockResolvedValue(null);

      await expect(
        service.markRead(
          studentId,
          conversationId,
          studentScope,
          '3',
        ),
      ).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('authorizes the exact context when listing conversations', async () => {
      await service.listConversations(
        adminId,
        adminScope,
      );

      expect(assertContextAccess)
        .toHaveBeenCalledWith(
          tx,
          adminId,
          adminScope,
        );

      expect(tx.staffConversation.findMany)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              participants: {
                some: {
                  accountId: adminId,
                  context: 'CLUB_ADMIN',
                  clubId,
                },
              },
            }),
          }),
        );
    });

    it('keeps the personal inbox separate from the administrative inbox', async () => {
      await service.listConversations(
        adminId,
        studentScope,
      );

      expect(tx.staffConversation.findMany)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              participants: {
                some: {
                  accountId: adminId,
                  context: 'STUDENT',
                  clubId: null,
                },
              },
            }),
          }),
        );
    });

    it('rejects unauthorized unread-count requests', async () => {
      assertContextAccess.mockRejectedValue(
        new ForbiddenException(),
      );

      await expect(
        service.unreadCount(
          studentId,
          adminScope,
        ),
      ).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      expect(tx.$queryRaw)
        .not.toHaveBeenCalled();
    });

    it('returns the unread count as a number', async () => {
      tx.$queryRaw.mockResolvedValue([
        {
          unreadCount: 7n,
        },
      ]);

      const result = await service.unreadCount(
        studentId,
        studentScope,
      );

      expect(result).toEqual({
        unreadCount: 7,
      });
    });
  });
  describe('transaction lifecycle protection', () => {
  it('rechecks recipient authorization after acquiring creation locks', async () => {
    assertStaffRecipientAccess
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new ForbiddenException(),
      );

    await expect(
      service.createConversation(
        adminId,
        adminScope,
        studentId,
        studentScope,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(assertStaffRecipientAccess)
      .toHaveBeenCalledTimes(2);

    expect(tx.staffConversation.findUnique)
      .not.toHaveBeenCalled();

    expect(tx.staffConversation.create)
      .not.toHaveBeenCalled();
  });

  it('rejects conversation creation when an account disappears during locking', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([
        { id: clubId },
      ])
      .mockResolvedValueOnce([]);

    await expect(
      service.createConversation(
        adminId,
        adminScope,
        studentId,
        studentScope,
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(tx.staffConversation.create)
      .not.toHaveBeenCalled();
  });

  it('rejects sending when authorization changes after locking', async () => {
    assertContextAccess
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new ForbiddenException(),
      );

    await expect(
      service.sendMessage(
        adminId,
        conversationId,
        adminScope,
        clientMessageId,
        'Unauthorized message',
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(assertContextAccess)
      .toHaveBeenCalledTimes(2);

    expect(tx.staffConversation.update)
      .not.toHaveBeenCalled();

    expect(tx.staffMessage.create)
      .not.toHaveBeenCalled();
  });

  it('rejects sending when the account no longer exists', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    await expect(
      service.sendMessage(
        studentId,
        conversationId,
        studentScope,
        clientMessageId,
        'Unauthorized message',
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(tx.staffConversation.update)
      .not.toHaveBeenCalled();

    expect(tx.staffMessage.create)
      .not.toHaveBeenCalled();
  });

  it('rejects read updates when authorization changes after locking', async () => {
    assertContextAccess
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new ForbiddenException(),
      );

    await expect(
      service.markRead(
        adminId,
        conversationId,
        adminScope,
        '3',
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(assertContextAccess)
      .toHaveBeenCalledTimes(2);

    expect(tx.staffConversationParticipant.update)
      .not.toHaveBeenCalled();
  });

  it('rejects read updates when the account no longer exists', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    await expect(
      service.markRead(
        studentId,
        conversationId,
        studentScope,
        '3',
      ),
    ).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(tx.staffConversationParticipant.update)
      .not.toHaveBeenCalled();
  });
});
});