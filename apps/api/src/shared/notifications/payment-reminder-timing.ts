import {
  isUpcomingReminderDue,
  REMINDER_DAY_MS,
} from './reminder-timing';

export interface PaymentReminderTimingInput {
  now: Date;

  activationWatermark: Date;

  openedAt: Date;

  paymentDeadlineAt: Date | null;
}

export function isPaymentReminderDue(
  input: PaymentReminderTimingInput,
): boolean {
  const {
    now,
    activationWatermark,
    openedAt,
    paymentDeadlineAt,
  } = input;

  if (!paymentDeadlineAt) {
    return false;
  }

  const openedAtMs = openedAt.getTime();

  const deadlineMs =
    paymentDeadlineAt.getTime();

  const nowMs = now.getTime();

  if (
    !Number.isFinite(openedAtMs) ||
    !Number.isFinite(deadlineMs) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(
      activationWatermark.getTime(),
    )
  ) {
    return false;
  }

  if (nowMs < openedAtMs) {
    return false;
  }

  const paymentWindowMs =
    deadlineMs - openedAtMs;

  // Short payment windows receive the existing
  // initial notification and expiry notification only.
  if (
    paymentWindowMs <= REMINDER_DAY_MS
  ) {
    return false;
  }

  return isUpcomingReminderDue({
    now,
    activationWatermark,

    deadline: paymentDeadlineAt,

    leadTimeMs: REMINDER_DAY_MS,
  });
}