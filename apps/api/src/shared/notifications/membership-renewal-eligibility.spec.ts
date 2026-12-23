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

import type {
  ClubEligibilityService,
} from '../../modules/clubs/club-eligibility.service';

import {
  resolveMembershipRenewalEligibility,
} from './membership-reminder-eligibility';

describe('Membership renewal reminder eligibility', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');

  const formerMembership = {
    activatedAt: new Date('2025-12-01T00:00:00.000Z'),
    expiresAt: new Date('2026-12-01T00:00:00.000Z'),
  };

  const activeMembership = {
    activatedAt: new Date('2026-12-01T00:00:00.000Z'),
    expiresAt: new Date('2027-12-01T00:00:00.000Z'),
  };

  const futureMembership = {
    activatedAt: new Date('2027-01-01T00:00:00.000Z'),
    expiresAt: new Date('2028-01-01T00:00:00.000Z'),
  };

 const accountFindFirst =
  jest.fn<(args: unknown) => Promise<unknown>>();

const membershipFindMany =
  jest.fn<(args: unknown) => Promise<unknown>>();

const applicationFindFirst =
  jest.fn<(args: unknown) => Promise<unknown>>();

const evaluateForAccount =
  jest.fn<
    (
      accountId: string,
      clubId: string,
      tx: unknown,
    ) => Promise<unknown>
  >();


  const tx = {
    account: {
      findFirst: accountFindFirst,
    },

    membership: {
      findMany: membershipFindMany,
    },

    membershipApplication: {
      findFirst: applicationFindFirst,
    },
  } as unknown as Prisma.TransactionClient;

  const eligibilityService = {
    evaluateForAccount,
  } as unknown as ClubEligibilityService;

  const input = {
    studentId: 'student-1',
    clubId: 'club-1',
    now,
    registrationAvailable: true,
  };

  beforeEach(() => {
    jest.resetAllMocks();

    accountFindFirst.mockResolvedValue({
      id: 'account-1',
    });

    evaluateForAccount.mockResolvedValue({
      eligible: true,
      reason: 'ELIGIBLE',
    });

    membershipFindMany.mockResolvedValue([
      formerMembership,
    ]);

    applicationFindFirst.mockResolvedValue(null);
  });

  it('allows an eligible former member to renew', async () => {
    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(true);
  });

  it('rejects renewal when registration is closed', async () => {
    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        {
          ...input,
          registrationAvailable: false,
        },
      ),
    ).resolves.toBe(false);

    expect(accountFindFirst).not.toHaveBeenCalled();
  });

  it('rejects students without an active account', async () => {
    accountFindFirst.mockResolvedValue(null);

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('rejects academically ineligible students', async () => {
    evaluateForAccount.mockResolvedValue({
      eligible: false,
      reason: 'MAJOR_NOT_ALLOWED',
    });

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('rejects students from archived clubs', async () => {
    evaluateForAccount.mockResolvedValue({
      eligible: false,
      reason: 'CLUB_ARCHIVED',
    });

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('rejects first-time applicants', async () => {
    membershipFindMany.mockResolvedValue([]);

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('rejects currently active members', async () => {
    membershipFindMany.mockResolvedValue([
      formerMembership,
      activeMembership,
    ]);

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('rejects future confirmed memberships', async () => {
    membershipFindMany.mockResolvedValue([
      formerMembership,
      futureMembership,
    ]);

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('rejects students with pending applications', async () => {
    applicationFindFirst.mockResolvedValue({
      id: 'application-1',
    });

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('allows renewal at the exact membership expiry instant', async () => {
    membershipFindMany.mockResolvedValue([
      {
        activatedAt: formerMembership.activatedAt,
        expiresAt: now,
      },
    ]);

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(true);
  });

  it('rejects renewal at the exact membership activation instant', async () => {
    membershipFindMany.mockResolvedValue([
      formerMembership,
      {
        activatedAt: now,
        expiresAt: futureMembership.expiresAt,
      },
    ]);

    await expect(
      resolveMembershipRenewalEligibility(
        tx,
        eligibilityService,
        input,
      ),
    ).resolves.toBe(false);
  });

  it('checks academic eligibility using the same transaction', async () => {
    await resolveMembershipRenewalEligibility(
      tx,
      eligibilityService,
      input,
    );

    expect(evaluateForAccount).toHaveBeenCalledWith(
      'account-1',
      'club-1',
      tx,
    );
  });

  it('requires an active student account', async () => {
    await resolveMembershipRenewalEligibility(
      tx,
      eligibilityService,
      input,
    );

    expect(accountFindFirst).toHaveBeenCalledWith({
      where: {
        universityStudentId: 'student-1',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
      select: {
        id: true,
      },
    });
  });

  it('checks both pending payment and payment processing', async () => {
    await resolveMembershipRenewalEligibility(
      tx,
      eligibilityService,
      input,
    );

    expect(applicationFindFirst).toHaveBeenCalledWith({
      where: {
        studentId: 'student-1',
        clubId: 'club-1',
        status: {
          in: [
            'PENDING_PAYMENT',
            'PAYMENT_PROCESSING',
          ],
        },
      },
      select: {
        id: true,
      },
    });
  });
});