import type { Prisma } from '../../generated/prisma/client';

import {
  notifyBoardTransition,
  type BoardNotificationKind,
} from './board-notifications';

describe('Board transition notifications', () => {
  const accountId =
    '11111111-1111-4111-8111-111111111111';

  const sourceId =
    '22222222-2222-4222-8222-222222222222';

  const occurredAt = new Date(
    '2026-12-31T10:00:00.000Z',
  );

  const prisma = {
    account: {
      findUnique: jest.fn(),
    },
    $executeRaw: jest.fn(),
  };

  const tx =
    prisma as unknown as Prisma.TransactionClient;

  const kinds: BoardNotificationKind[] = [
    'BOARD_NOMINATION_CREATED',
    'BOARD_NOMINATION_PAYMENT_REQUIRED',
    'BOARD_NOMINATION_QUALIFIED',
    'BOARD_NOMINATION_WITHDRAWN',
    'BOARD_APPOINTMENT_CREATED',
    'BOARD_APPOINTMENT_TERMINATED',
    'CLUB_ADMIN_ACCESS_GRANTED',
    'CLUB_ADMIN_ACCESS_REMOVED',
  ];

  function input(
    kind: BoardNotificationKind =
      'BOARD_NOMINATION_CREATED',
  ) {
    return {
      recipientAccountId: accountId,
      sourceId,
      kind,
      title: 'Test notification',
      body: 'Test notification body',
      targetReference: `board-nomination:${sourceId}`,
      occurredAt,
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();

    prisma.account.findUnique.mockResolvedValue({
      id: accountId,
      role: 'STUDENT',
      status: 'ACTIVE',
    });

    prisma.$executeRaw.mockResolvedValue(1);
  });

  it.each(kinds)(
    'persists %s as a personal board notification',
    async kind => {
      await notifyBoardTransition(tx, input(kind));

      expect(prisma.$executeRaw)
        .toHaveBeenCalledTimes(1);

      const call =
        prisma.$executeRaw.mock.calls[0];

      expect(call[1]).toEqual([accountId]);
      expect(call[2]).toEqual(['PERSONAL']);
      expect(call[3]).toEqual([null]);
      expect(call[4]).toEqual(['BOARD']);
      expect(call[5]).toEqual([null]);
      expect(call[6]).toEqual([kind]);
      expect(call[7]).toEqual([
        'Test notification',
      ]);
      expect(call[8]).toEqual([
        'Test notification body',
      ]);
      expect(call[9]).toEqual([
        `board-nomination:${sourceId}`,
      ]);
      expect(call[11]).toEqual([occurredAt]);
    },
  );

  it('does not notify a missing account', async () => {
    prisma.account.findUnique.mockResolvedValue(null);

    await notifyBoardTransition(tx, input());

    expect(prisma.$executeRaw)
      .not.toHaveBeenCalled();
  });

  it('does not notify a disabled student', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: accountId,
      role: 'STUDENT',
      status: 'DISABLED',
    });

    await notifyBoardTransition(tx, input());

    expect(prisma.$executeRaw)
      .not.toHaveBeenCalled();
  });

  it.each(['SUPERVISOR', 'DEANSHIP', 'CLUB'])(
    'does not notify an account with role %s',
    async role => {
      prisma.account.findUnique.mockResolvedValue({
        id: accountId,
        role,
        status: 'ACTIVE',
      });

      await notifyBoardTransition(tx, input());

      expect(prisma.$executeRaw)
        .not.toHaveBeenCalled();
    },
  );

  it('generates the same deduplication key on retry', async () => {
    await notifyBoardTransition(tx, input());

    await notifyBoardTransition(tx, {
      ...input(),
      occurredAt: new Date(
        occurredAt.getTime() + 1000,
      ),
    });

    const first =
      prisma.$executeRaw.mock.calls[0][10];

    const second =
      prisma.$executeRaw.mock.calls[1][10];

    expect(first).toEqual(second);

    expect(first[0]).toMatch(
      /^notification:v2:[a-f0-9]{64}$/,
    );
  });

  it('generates distinct keys for different transitions', async () => {
    for (const kind of kinds) {
      await notifyBoardTransition(tx, input(kind));
    }

    const keys =
      prisma.$executeRaw.mock.calls.map(
        call => call[10][0],
      );

    expect(new Set(keys).size).toBe(kinds.length);
  });

  it('generates distinct keys for different source records', async () => {
    await notifyBoardTransition(tx, input());

    await notifyBoardTransition(tx, {
      ...input(),
      sourceId:
        '33333333-3333-4333-8333-333333333333',
    });

    expect(
      prisma.$executeRaw.mock.calls[0][10],
    ).not.toEqual(
      prisma.$executeRaw.mock.calls[1][10],
    );
  });

  it('propagates persistence failures', async () => {
    prisma.$executeRaw.mockRejectedValue(
      new Error('Notification persistence failed'),
    );

    await expect(
      notifyBoardTransition(tx, input()),
    ).rejects.toThrow(
      'Notification persistence failed',
    );
  });
});