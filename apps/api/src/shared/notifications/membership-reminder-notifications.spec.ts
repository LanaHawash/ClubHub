import {
  describe,
  expect,
  it,
  jest,
  beforeEach,
} from '@jest/globals';

import type {
  Prisma,
  Membership,
} from '../../generated/prisma/client';

import {
  notifyMembershipExpiryReminder,
  notifyMembershipRenewalAvailable,
  notifyMembershipRenewalClosing,
} from './membership-notifications';

describe('Membership reminder notifications', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');

  const membership = {
    id: 'membership-1',
    studentId: 'student-1',
    clubId: 'club-1',
    activatedAt: new Date('2025-12-23T12:00:00.000Z'),
    expiresAt: now,
  } as Membership;

  const accountFindFirst =
    jest.fn<(args: unknown) => Promise<unknown>>();

  const clubFindUniqueOrThrow =
    jest.fn<(args: unknown) => Promise<unknown>>();

  const executeRaw =
    jest.fn<(...args: unknown[]) => Promise<number>>();

  const tx = {
    account: {
      findFirst: accountFindFirst,
    },

    club: {
      findUniqueOrThrow: clubFindUniqueOrThrow,
    },

    $executeRaw: executeRaw,
  } as unknown as Prisma.TransactionClient;

  function getPersistencePayload(): string {
    return JSON.stringify(
      executeRaw.mock.calls.at(-1),
    );
  }

  beforeEach(() => {
    jest.resetAllMocks();

    accountFindFirst.mockResolvedValue({
      id: 'account-1',
    });

    clubFindUniqueOrThrow.mockResolvedValue({
      name: 'Engineering Club',
    });

    executeRaw.mockResolvedValue(1);
  });

  it('persists the seven-day expiry reminder', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'SEVEN_DAYS',
      now,
    );

    expect(executeRaw).toHaveBeenCalledTimes(1);

    expect(getPersistencePayload()).toContain(
      'MEMBERSHIP_EXPIRING_7_DAYS',
    );
  });

  it('persists the 24-hour expiry reminder', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'TWENTY_FOUR_HOURS',
      now,
    );

    expect(getPersistencePayload()).toContain(
      'MEMBERSHIP_EXPIRING_24_HOURS',
    );
  });

  it('persists standalone membership expiry', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'EXPIRED',
      now,
      false,
    );

    const payload = getPersistencePayload();

    expect(payload).toContain(
      'MEMBERSHIP_EXPIRED',
    );

    expect(payload).toContain(
      'Membership expired',
    );

    expect(payload).not.toContain(
      'renewal available',
    );
  });

  it('persists combined expiry and renewal availability', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'EXPIRED',
      now,
      true,
    );

    const payload = getPersistencePayload();

    expect(payload).toContain(
      'MEMBERSHIP_EXPIRED',
    );

    expect(payload).toContain(
      'renewal available',
    );

    expect(payload).toContain(
      'Engineering Club',
    );
  });

  it('shares the deduplication identity between expiry variants', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'EXPIRED',
      now,
      false,
    );

    const standaloneKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'EXPIRED',
      now,
      true,
    );

    const combinedKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    expect(standaloneKey).toBeDefined();
    expect(combinedKey).toBe(standaloneKey);
  });

  it('uses different identities for different expiry milestones', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'SEVEN_DAYS',
      now,
    );

    const sevenDayKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'TWENTY_FOUR_HOURS',
      now,
    );

    const dailyKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    expect(sevenDayKey).toBeDefined();
    expect(dailyKey).toBeDefined();
    expect(sevenDayKey).not.toBe(dailyKey);
  });

  it('persists a renewal opening notification', async () => {
    await notifyMembershipRenewalAvailable(
      tx,
      membership,
      {
        sourceId: 'window-1',
        effectiveAt: now,
      },
      now,
    );

    expect(getPersistencePayload()).toContain(
      'MEMBERSHIP_RENEWAL_AVAILABLE',
    );
  });

  it('preserves renewal opening identity across execution times', async () => {
    const opening = {
      sourceId: 'window-1',
      effectiveAt: now,
    };

    await notifyMembershipRenewalAvailable(
      tx,
      membership,
      opening,
      now,
    );

    const firstKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    await notifyMembershipRenewalAvailable(
      tx,
      membership,
      opening,
      new Date(now.getTime() + 60_000),
    );

    const secondKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    expect(firstKey).toBeDefined();
    expect(secondKey).toBe(firstKey);
  });

  it('persists a renewal closing reminder', async () => {
    await notifyMembershipRenewalClosing(
      tx,
      membership,
      {
        id: 'window-1',
        closesAt: new Date(
          '2026-12-24T12:00:00.000Z',
        ),
      },
      now,
    );

    expect(getPersistencePayload()).toContain(
      'MEMBERSHIP_RENEWAL_CLOSING',
    );
  });

  it('changes the closing occurrence when the deadline changes', async () => {
    await notifyMembershipRenewalClosing(
      tx,
      membership,
      {
        id: 'window-1',
        closesAt: new Date(
          '2026-12-24T12:00:00.000Z',
        ),
      },
      now,
    );

    const firstKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    await notifyMembershipRenewalClosing(
      tx,
      membership,
      {
        id: 'window-1',
        closesAt: new Date(
          '2026-12-30T12:00:00.000Z',
        ),
      },
      now,
    );

    const secondKey =
      getPersistencePayload().match(
        /notification:v1:[a-f0-9]{64}/,
      )?.[0];

    expect(firstKey).toBeDefined();
    expect(secondKey).toBeDefined();
    expect(firstKey).not.toBe(secondKey);
  });

  it('uses the existing membership notification target', async () => {
    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'EXPIRED',
      now,
    );

    expect(getPersistencePayload()).toContain(
      'membership:membership-1',
    );
  });

  it('does not notify a student without an active account', async () => {
    accountFindFirst.mockResolvedValue(null);

    await notifyMembershipExpiryReminder(
      tx,
      membership,
      'EXPIRED',
      now,
    );

    await notifyMembershipRenewalAvailable(
      tx,
      membership,
      {
        sourceId: 'window-1',
        effectiveAt: now,
      },
      now,
    );

    await notifyMembershipRenewalClosing(
      tx,
      membership,
      {
        id: 'window-1',
        closesAt: now,
      },
      now,
    );

    expect(executeRaw).not.toHaveBeenCalled();
  });
});