import type {
  MembershipApplicationStatus,
  EventRegistrationStatus,
  EventPaymentStatus,
  PaymentStatus,
} from '../../generated/prisma/client';

export interface MembershipPaymentReminderEligibility {
  status: MembershipApplicationStatus;
  clubActive: boolean;
  accountActive: boolean;
  paymentStatuses: readonly PaymentStatus[];
}

export interface EventPaymentReminderEligibility {
  status: EventRegistrationStatus;
  paymentStatus: EventPaymentStatus;
  eventAvailable: boolean;
  accountActive: boolean;
  attendee: boolean;
  amountDue: number;
  paymentStatuses: readonly PaymentStatus[];
}

function hasBlockingPayment(
  statuses: readonly PaymentStatus[],
): boolean {
  return statuses.some(
    status =>
      status === 'PROCESSING' ||
      status === 'CONFIRMED' ||
      status === 'REFUND_REQUIRED' ||
      status === 'REFUNDED',
  );
}

export function isMembershipPaymentReminderEligible(
  input: MembershipPaymentReminderEligibility,
): boolean {
  return (
    input.status === 'PENDING_PAYMENT' &&
    input.clubActive &&
    input.accountActive &&
    !hasBlockingPayment(
      input.paymentStatuses,
    )
  );
}

export function isEventPaymentReminderEligible(
  input: EventPaymentReminderEligibility,
): boolean {
  const payableStatus =
    input.paymentStatus === 'PENDING' ||
    input.paymentStatus === 'FAILED';

  return (
    input.status === 'PENDING_PAYMENT' &&
    payableStatus &&
    input.eventAvailable &&
    input.accountActive &&
    input.attendee &&
    Number.isFinite(input.amountDue) &&
    input.amountDue > 0 &&
    !hasBlockingPayment(
      input.paymentStatuses,
    )
  );
}

export function resolveEventPaymentReminderDeadline(
  paymentDeadlineAt: Date | null,
  registrationDeadlineAt: Date | null,
  startsAt: Date | null,
): Date | null {
  if (
    !paymentDeadlineAt ||
    !registrationDeadlineAt ||
    !startsAt
  ) {
    return null;
  }

  const timestamps = [
    paymentDeadlineAt.getTime(),
    registrationDeadlineAt.getTime(),
    startsAt.getTime(),
  ];

  if (
    timestamps.some(
      value => !Number.isFinite(value),
    )
  ) {
    return null;
  }

  return new Date(
    Math.min(...timestamps),
  );
}