import {
  isUpcomingReminderDue,
  isEffectiveReminderDue,
  REMINDER_DAY_MS,
} from './reminder-timing';

import type {
  MembershipExpiryReminderMilestone,
} from './membership-notifications';

export interface MembershipExpiryReminderInput {
  now: Date;
  activationWatermark: Date;
  expiresAt: Date;
}

/**
 * Selects the most relevant membership expiry milestone.
 *
 * Membership coverage and renewal eligibility must
 * be verified separately by the caller.
 */
export function resolveMembershipExpiryReminder(
  input: MembershipExpiryReminderInput,
): MembershipExpiryReminderMilestone | null {
  const {
    now,
    activationWatermark,
    expiresAt,
  } = input;

  if (now >= expiresAt) {
    return isEffectiveReminderDue({
      now,
      activationWatermark,
      effectiveAt: expiresAt,
    })
      ? 'EXPIRED'
      : null;
  }

  if (isUpcomingReminderDue({
    now,
    activationWatermark,
    deadline: expiresAt,
    leadTimeMs: REMINDER_DAY_MS,
  })) {
    return 'TWENTY_FOUR_HOURS';
  }

  if (isUpcomingReminderDue({
    now,
    activationWatermark,
    deadline: expiresAt,
    leadTimeMs: 7 * REMINDER_DAY_MS,
  })) {
    return 'SEVEN_DAYS';
  }

  return null;
}