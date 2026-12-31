import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  buildNotificationDedupKey,
  persistNotification,
  persistNotifications,
  persistIndividualNotifications,
} from './notification-persistence';

import type {
  PersistNotificationInput,
} from './notification-persistence';

describe('General notification persistence', () => {
  const recipientAccountId =
    '00000000-0000-4000-8000-000000000001';

  const secondAccountId =
    '00000000-0000-4000-8000-000000000002';

  const eventId =
    '00000000-0000-4000-8000-000000000003';

  const input: PersistNotificationInput = {
    recipientAccountId,
    category: 'MEMBERSHIP',
    kind: 'MEMBERSHIP_ACTIVATED',
    transitionId: 'membership-activation-1',
    title: 'Membership activated',
    body: 'Your membership is now active.',
    targetReference: 'membership:fixture-1',
    occurredAt: new Date('2026-12-22T12:00:00Z'),
  };

  let executeRaw: jest.Mock;

  let tx: Prisma.TransactionClient;

  beforeEach(() => {
    executeRaw = jest.fn().mockResolvedValue(1);

    tx = {
      $executeRaw: executeRaw,
    } as unknown as Prisma.TransactionClient;
  });

  describe('Deduplication identity', () => {
    it('generates a deterministic notification key', () => {
      const first = buildNotificationDedupKey(input);

      const second = buildNotificationDedupKey({
        ...input,
      });

      expect(first).toBe(second);

      expect(first).toMatch(
        /^notification:v1:[a-f0-9]{64}$/,
      );
    });

    it('creates different keys for different recipients', () => {
      expect(
        buildNotificationDedupKey(input),
      ).not.toBe(
        buildNotificationDedupKey({
          ...input,
          recipientAccountId: secondAccountId,
        }),
      );
    });

    it('creates different keys for different categories', () => {
      expect(
        buildNotificationDedupKey(input),
      ).not.toBe(
        buildNotificationDedupKey({
          ...input,
          category: 'PAYMENT',
        }),
      );
    });

    it('creates different keys for different notification kinds', () => {
      expect(
        buildNotificationDedupKey(input),
      ).not.toBe(
        buildNotificationDedupKey({
          ...input,
          kind: 'MEMBERSHIP_EXPIRED',
        }),
      );
    });

    it('creates different keys for different transitions', () => {
      expect(
        buildNotificationDedupKey(input),
      ).not.toBe(
        buildNotificationDedupKey({
          ...input,
          transitionId: 'membership-activation-2',
        }),
      );
    });

    it('creates different keys for different event associations', () => {
      expect(
        buildNotificationDedupKey(input),
      ).not.toBe(
        buildNotificationDedupKey({
          ...input,
          eventId,
        }),
      );
    });

    it('treats missing and null event IDs identically', () => {
      expect(
        buildNotificationDedupKey(input),
      ).toBe(
        buildNotificationDedupKey({
          ...input,
          eventId: null,
        }),
      );
    });

    it('does not change identity when notification content changes', () => {
      const changed: PersistNotificationInput = {
        ...input,
        title: 'Updated title',
        body: 'Updated body',
        targetReference: 'membership:updated',
        occurredAt: new Date('2026-12-23T12:00:00Z'),
      };

      expect(
        buildNotificationDedupKey(changed),
      ).toBe(
        buildNotificationDedupKey(input),
      );
    });
  it('separates personal and club administrator identities', () => {
  const personalKey = buildNotificationDedupKey({
    ...input,
    context: 'PERSONAL',
  });

  const adminKey = buildNotificationDedupKey({
    ...input,
    context: 'CLUB_ADMIN',
    contextClubId: 'club-1',
  });

  expect(personalKey).not.toBe(adminKey);
});

it('separates notification identities for different clubs', () => {
  const firstKey = buildNotificationDedupKey({
    ...input,
    context: 'CLUB_ADMIN',
    contextClubId: 'club-1',
  });

  const secondKey = buildNotificationDedupKey({
    ...input,
    context: 'CLUB_ADMIN',
    contextClubId: 'club-2',
  });

  expect(firstKey).not.toBe(secondKey);
});
  });

  describe('Persistence operations', () => {
    it('does not execute SQL for an empty notification list', async () => {
      await persistIndividualNotifications(tx, []);

      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('does not execute SQL for an empty recipient list', async () => {
      await persistNotifications(tx, {
        ...input,
        recipientAccountIds: [],
      });

      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('persists an individual notification using one SQL operation', async () => {
      await persistNotification(tx, input);

      expect(executeRaw).toHaveBeenCalledTimes(1);

      expect(executeRaw.mock.calls[0][1]).toEqual([
        recipientAccountId,
      ]);
    });

    it('deduplicates repeated recipients before persistence', async () => {
      await persistNotifications(tx, {
        ...input,
        recipientAccountIds: [
          recipientAccountId,
          secondAccountId,
          recipientAccountId,
          secondAccountId,
        ],
      });

      expect(executeRaw).toHaveBeenCalledTimes(1);

      const recipients =
        executeRaw.mock.calls[0][1] as string[];

      expect(recipients).toHaveLength(2);

      expect(new Set(recipients)).toEqual(
        new Set([
          recipientAccountId,
          secondAccountId,
        ]),
      );
    });

    it('preserves the first content for duplicate identities', async () => {
      await persistIndividualNotifications(tx, [
        input,
        {
          ...input,
          title: 'Duplicate title',
          body: 'Duplicate body',
        },
      ]);

      expect(executeRaw).toHaveBeenCalledTimes(1);

      const args = executeRaw.mock.calls[0];

      expect(args[1]).toEqual([
        recipientAccountId,
      ]);

      expect(args[7]).toEqual([
  input.title,
]);

      expect(args[8]).toEqual([
  input.body,
]);
    });

    it('supports notifications without event associations', async () => {
      await persistNotification(tx, input);

      expect(executeRaw.mock.calls[0][3]).toEqual([
        null,
      ]);
    });

    it('supports notifications without target references', async () => {
      await persistNotification(tx, {
        ...input,
        targetReference: null,
      });

      expect(executeRaw.mock.calls[0][9]).toEqual([
  null,
]);
    });

    it('uses active-account filtering and conflict protection', async () => {
      await persistNotification(tx, input);

      const sql = (
        executeRaw.mock.calls[0][0] as TemplateStringsArray
      ).join(' ');

      expect(sql).toContain(
        "WHERE account.status = 'ACTIVE'",
      );

      expect(sql).toContain(
        'ON CONFLICT ("dedupKey") DO NOTHING',
      );
    });

    it('propagates persistence errors to the caller', async () => {
      executeRaw.mockRejectedValueOnce(
        new Error('Database failure'),
      );

      await expect(
        persistNotification(tx, input),
      ).rejects.toThrow('Database failure');
    });
  it('persists personal notification context', async () => {
  await persistNotification(tx, {
    ...input,
    context: 'PERSONAL',
  });

  const args = executeRaw.mock.calls[0];

  expect(args[2]).toEqual(['PERSONAL']);
  expect(args[3]).toEqual([null]);
});

it('persists club administrator notification context', async () => {
  const clubId = '11111111-1111-4111-8111-111111111111';

  await persistNotification(tx, {
    ...input,
    context: 'CLUB_ADMIN',
    contextClubId: clubId,
  });

  const args = executeRaw.mock.calls[0];

  expect(args[2]).toEqual(['CLUB_ADMIN']);
  expect(args[3]).toEqual([clubId]);
});

it('persists staff notification context', async () => {
  await persistNotification(tx, {
    ...input,
    context: 'STAFF',
  });

  const args = executeRaw.mock.calls[0];

  expect(args[2]).toEqual(['STAFF']);
  expect(args[3]).toEqual([null]);
});

it('rejects club administrator notifications without a club ID', async () => {
  await expect(
    persistNotification(tx, {
      ...input,
      context: 'CLUB_ADMIN',
    }),
  ).rejects.toThrow(
    'Club administrator notifications require a club ID.',
  );

  expect(executeRaw).not.toHaveBeenCalled();
});

it('rejects personal notifications containing a context club ID', async () => {
  await expect(
    persistNotification(tx, {
      ...input,
      context: 'PERSONAL',
      contextClubId: '11111111-1111-4111-8111-111111111111',
    }),
  ).rejects.toThrow(
    'Only club administrator notifications may have a club ID.',
  );

  expect(executeRaw).not.toHaveBeenCalled();
});
  });
});
