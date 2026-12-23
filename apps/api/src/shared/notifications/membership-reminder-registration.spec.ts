import {
  describe,
  expect,
  it,
  jest,
  beforeEach,
} from '@jest/globals';

import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  resolveMembershipReminderRegistration,
} from './membership-reminder-registration';

describe('Membership reminder registration availability', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');

  const opensAt =
    new Date('2026-12-20T08:00:00.000Z');

  const closesAt =
    new Date('2026-12-24T12:00:00.000Z');

  const clubId = 'club-1';

  const activeWindow = {
    id: 'window-1',
    opensAt,
    closesAt,
    effectiveFeeVersionId: 'fee-1',
  };

  const clubFindUnique =
    jest.fn<(args: unknown) => Promise<unknown>>();

  const feeFindFirst =
    jest.fn<(args: unknown) => Promise<unknown>>();

  const windowFindFirst =
    jest.fn<(args: unknown) => Promise<unknown>>();

  const tx = {
    club: {
      findUnique: clubFindUnique,
    },

    clubMembershipFeeVersion: {
      findFirst: feeFindFirst,
    },

    clubRegistrationWindow: {
      findFirst: windowFindFirst,
    },
  } as unknown as Prisma.TransactionClient;

  const resolve = () =>
    resolveMembershipReminderRegistration(
      tx,
      clubId,
      now,
    );

  beforeEach(() => {
    jest.resetAllMocks();

    clubFindUnique.mockResolvedValue({
      status: 'ACTIVE',
      membershipSettings: {
        registrationMode: 'WINDOWED',
      registrationModeEffectiveAt:
    new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    feeFindFirst.mockResolvedValue({
      id: 'fee-1',
    });

    windowFindFirst.mockResolvedValue(
      activeWindow,
    );
  });

  it('returns the effective window opening and closing', async () => {
    await expect(resolve()).resolves.toEqual({
      registrationAvailable: true,
      registrationMode: 'WINDOWED',

      opening: {
        sourceId: 'window-1',
        effectiveAt: opensAt,
      },

      closingAt: closesAt,
    });
  });

  it('rejects a missing club', async () => {
    clubFindUnique.mockResolvedValue(null);

    await expect(resolve()).resolves.toEqual({
      registrationAvailable: false,
      registrationMode: null,
      opening: null,
      closingAt: null,
    });
  });

  it('rejects an archived club', async () => {
    clubFindUnique.mockResolvedValue({
      status: 'ARCHIVED',
      membershipSettings: {
        registrationMode: 'WINDOWED',
        registrationModeEffectiveAt:
    new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    const result = await resolve();

    expect(result.registrationAvailable).toBe(false);

    expect(windowFindFirst)
      .not.toHaveBeenCalled();
  });

  it('rejects unconfigured membership registration', async () => {
    clubFindUnique.mockResolvedValue({
      status: 'ACTIVE',
      membershipSettings: null,
    });

    const result = await resolve();

    expect(result.registrationAvailable).toBe(false);
    expect(result.registrationMode).toBeNull();
  });

  it('rejects registration without an effective window', async () => {
    windowFindFirst.mockResolvedValue(null);

    await expect(resolve()).resolves.toEqual({
      registrationAvailable: false,
      registrationMode: 'WINDOWED',
      opening: null,
      closingAt: null,
    });
  });

  it('waits for the effective fee snapshot', async () => {
    windowFindFirst.mockResolvedValue({
      ...activeWindow,
      effectiveFeeVersionId: null,
    });

    const result = await resolve();

    expect(result.registrationAvailable).toBe(false);
    expect(result.opening).toBeNull();
    expect(result.closingAt).toBeNull();
  });

  it('queries windows using inclusive opening and exclusive closing', async () => {
    await resolve();

    expect(windowFindFirst).toHaveBeenCalledWith({
      where: {
        clubId,

        opensAt: {
          lte: now,
        },

        closesAt: {
          gt: now,
        },

        closedAt: null,
        canceledAt: null,
      },

      select: {
        id: true,
        opensAt: true,
        closesAt: true,
        effectiveFeeVersionId: true,
      },

      orderBy: {
        opensAt: 'asc',
      },
    });
  });

  it('does not query standard fees for windowed registration', async () => {
    await resolve();

    expect(feeFindFirst).not.toHaveBeenCalled();
  });

  it('uses the latest effective closing deadline', async () => {
    const extendedClosing =
      new Date('2026-12-30T12:00:00.000Z');

    windowFindFirst.mockResolvedValue({
      ...activeWindow,
      closesAt: extendedClosing,
    });

    const result = await resolve();

    expect(result.closingAt).toEqual(
      extendedClosing,
    );

    expect(result.opening).toEqual({
      sourceId: 'window-1',
      effectiveAt: opensAt,
    });
  });

 it('allows always-open registration with effective fees', async () => {
  clubFindUnique.mockResolvedValue({
    status: 'ACTIVE',
    membershipSettings: {
      registrationMode: 'ALWAYS_OPEN',
      registrationModeEffectiveAt:
        new Date('2026-12-20T12:00:00.000Z'),
    },
  });

  await expect(resolve()).resolves.toEqual({
    registrationAvailable: true,
    registrationMode: 'ALWAYS_OPEN',
    opening: {
      sourceId: `always-open:${clubId}`,
      effectiveAt:
        new Date('2026-12-20T12:00:00.000Z'),
    },
    closingAt: null,
  });
});

  it('rejects always-open registration without effective fees', async () => {
    clubFindUnique.mockResolvedValue({
      status: 'ACTIVE',
      membershipSettings: {
        registrationMode: 'ALWAYS_OPEN',
        registrationModeEffectiveAt:
    new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    feeFindFirst.mockResolvedValue(null);

    await expect(resolve()).resolves.toEqual({
      registrationAvailable: false,
      registrationMode: 'ALWAYS_OPEN',
      opening: null,
      closingAt: null,
    });
  });

  it('queries only currently effective standard fees', async () => {
    clubFindUnique.mockResolvedValue({
      status: 'ACTIVE',
      membershipSettings: {
        registrationMode: 'ALWAYS_OPEN',
        registrationModeEffectiveAt:
    new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    await resolve();

    expect(feeFindFirst).toHaveBeenCalledWith({
      where: {
        clubId,
        purpose: 'STANDARD',

        effectiveAt: {
          lte: now,
        },
      },

      select: {
        id: true,
      },

      orderBy: {
        effectiveAt: 'desc',
      },
    });
  });

  it('does not query windows for always-open registration', async () => {
    clubFindUnique.mockResolvedValue({
      status: 'ACTIVE',
      membershipSettings: {
        registrationMode: 'ALWAYS_OPEN',
        registrationModeEffectiveAt:
    new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    await resolve();

    expect(windowFindFirst)
      .not.toHaveBeenCalled();
  });

  it('preserves the persisted opening identity across repeated checks', async () => {
    const first = await resolve();

    const second =
      await resolveMembershipReminderRegistration(
        tx,
        clubId,
        new Date('2026-12-23T13:00:00.000Z'),
      );

    expect(second.opening).toEqual(first.opening);
    expect(second.closingAt).toEqual(first.closingAt);
  });

it('preserves always-open identity when effective fees change', async () => {
  const modeEffectiveAt =
    new Date('2026-12-20T12:00:00.000Z');

  clubFindUnique.mockResolvedValue({
    status: 'ACTIVE',

    membershipSettings: {
      registrationMode: 'ALWAYS_OPEN',
      registrationModeEffectiveAt: modeEffectiveAt,
    },
  });

  feeFindFirst.mockResolvedValue({
    id: 'fee-1',
  });

  const first = await resolve();

  feeFindFirst.mockResolvedValue({
    id: 'fee-2',
  });

  const second = await resolve();

  expect(first.opening).toEqual({
    sourceId: `always-open:${clubId}`,
    effectiveAt: modeEffectiveAt,
  });

  expect(second.opening).toEqual(first.opening);
});

it('uses a new effective timestamp after a registration mode transition', async () => {
  clubFindUnique.mockResolvedValue({
    status: 'ACTIVE',

    membershipSettings: {
      registrationMode: 'ALWAYS_OPEN',

      registrationModeEffectiveAt:
        new Date('2026-12-20T12:00:00.000Z'),
    },
  });

  const first = await resolve();

  clubFindUnique.mockResolvedValue({
    status: 'ACTIVE',

    membershipSettings: {
      registrationMode: 'ALWAYS_OPEN',

      registrationModeEffectiveAt:
        new Date('2026-12-22T12:00:00.000Z'),
    },
  });

  const second = await resolve();

  expect(first.opening).not.toBeNull();
  expect(second.opening).not.toBeNull();

  expect(second.opening?.sourceId).toBe(
    first.opening?.sourceId,
  );

  expect(second.opening?.effectiveAt).not.toEqual(
    first.opening?.effectiveAt,
  );
});

it('does not assign a closing deadline to always-open registration', async () => {
  clubFindUnique.mockResolvedValue({
    status: 'ACTIVE',

    membershipSettings: {
      registrationMode: 'ALWAYS_OPEN',

      registrationModeEffectiveAt:
        new Date('2026-12-20T12:00:00.000Z'),
    },
  });

  const result = await resolve();

  expect(result.registrationAvailable).toBe(true);
  expect(result.opening).not.toBeNull();
  expect(result.closingAt).toBeNull();
});

});