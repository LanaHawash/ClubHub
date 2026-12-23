import {
  evaluateMembershipCoverage,
} from '../membership/membership-coverage';

import {
  isMembershipActive,
} from '../membership/membership-time';

import type {
  Prisma,
} from '../../generated/prisma/client';

import type {
  ClubEligibilityService,
} from '../../modules/clubs/club-eligibility.service';

import {
  resolveMembershipAction,
} from '../membership/membership-action';

export interface ReminderMembershipInterval {
  id: string;
  activatedAt: Date;
  expiresAt: Date;
}

/**
 * Determines whether an expiry reminder remains relevant
 * for a confirmed membership interval.
 *
 * All supplied memberships must belong to the same
 * student and club.
 */
export function isMembershipExpiryReminderRelevant(
  membership: ReminderMembershipInterval,
  memberships: readonly ReminderMembershipInterval[],
  now: Date,
): boolean {
  if (membership.activatedAt > now) {
    return false;
  }

  const otherMemberships = memberships.filter(
    (other) => other.id !== membership.id,
  );

  /*
   * Suppress expiry when another confirmed membership
   * provides coverage across the expiration boundary.
   */
  const boundaryCoverage = evaluateMembershipCoverage(
    otherMemberships,
    membership.expiresAt,
    new Date(membership.expiresAt.getTime() + 1),
  );

  if (boundaryCoverage.fullyCovered) {
    return false;
  }

  /*
   * An expired historical membership must not generate
   * a reminder after the student has become active again.
   */
  if (now >= membership.expiresAt) {
    const hasCurrentMembership = otherMemberships.some(
      (other) =>
        isMembershipActive(
          other.activatedAt,
          other.expiresAt,
          now,
        ),
    );

    if (hasCurrentMembership) {
      return false;
    }

    /*
     * Suppress older expiry records when a subsequent
     * membership has already taken effect.
     */
    const hasSubsequentMembership = otherMemberships.some(
      (other) =>
        other.activatedAt >= membership.expiresAt &&
        other.activatedAt <= now,
    );

    if (hasSubsequentMembership) {
      return false;
    }
  }

  return true;
}

export interface MembershipRenewalEligibilityInput {
  studentId: string;
  clubId: string;
  now: Date;
  registrationAvailable: boolean;
}

/**
 * Determines whether a former member can currently renew.
 *
 * The caller must hold the appropriate membership locks
 * and supply authoritative registration availability.
 */
export async function resolveMembershipRenewalEligibility(
  tx: Prisma.TransactionClient,
  eligibilityService: ClubEligibilityService,
  input: MembershipRenewalEligibilityInput,
): Promise<boolean> {
  const {
    studentId,
    clubId,
    now,
    registrationAvailable,
  } = input;

  if (!registrationAvailable) {
    return false;
  }

  const account = await tx.account.findFirst({
    where: {
      universityStudentId: studentId,
      role: 'STUDENT',
      status: 'ACTIVE',
    },

    select: {
      id: true,
    },
  });

  if (!account) {
    return false;
  }

  const eligibility =
    await eligibilityService.evaluateForAccount(
      account.id,
      clubId,
      tx,
    );

  if (!eligibility.eligible) {
    return false;
  }

  const memberships = await tx.membership.findMany({
    where: {
      studentId,
      clubId,
    },

    select: {
      activatedAt: true,
      expiresAt: true,
    },
  });

  const alreadyActiveMember = memberships.some(
    (membership) =>
      isMembershipActive(
        membership.activatedAt,
        membership.expiresAt,
        now,
      ),
  );

 const hasPreviousMembership =
  memberships.length > 0;

  const hasFutureConfirmedMembership =
  memberships.some(
    (membership) =>
      membership.activatedAt > now &&
      membership.expiresAt >
        membership.activatedAt,
  );

if (hasFutureConfirmedMembership) {
  return false;
}

  const pendingApplication =
    await tx.membershipApplication.findFirst({
      where: {
        studentId,
        clubId,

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

  if (pendingApplication) {
    return false;
  }

  const action = resolveMembershipAction({
    academicallyEligible: eligibility.eligible,

    registrationAvailable,

    alreadyActiveMember,

    hasPreviousMembership,

    pendingApplication: null,
  });

  return action === 'RENEW';
}

export interface RenewalOpeningEligibilityInput {
  memberships: readonly ReminderMembershipInterval[];
  openingAt: Date;
  now: Date;
}

export function isRenewalOpeningReminderRelevant(
  input: RenewalOpeningEligibilityInput,
): boolean {
  const {
    memberships,
    openingAt,
    now,
  } = input;

  if (openingAt > now) {
    return false;
  }

  const hadExpiredMembership =
    memberships.some(
      (membership) =>
        membership.expiresAt < openingAt,
    );

  if (!hadExpiredMembership) {
    return false;
  }

  const wasActiveAtOpening =
    memberships.some(
      (membership) =>
        isMembershipActive(
          membership.activatedAt,
          membership.expiresAt,
          openingAt,
        ),
    );

  if (wasActiveAtOpening) {
    return false;
  }

  const expiredAtOpening =
    memberships.some(
      (membership) =>
        membership.expiresAt.getTime() ===
        openingAt.getTime(),
    );

  if (expiredAtOpening) {
    return false;
  }

  const activatedSinceOpening =
    memberships.some(
      (membership) =>
        membership.activatedAt >= openingAt &&
        membership.activatedAt <= now,
    );

  return !activatedSinceOpening;
}