import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import type {
  EventPaymentHistory,
  PaymentStatus,
  PaymentAttemptStatus,
  EventRefundStatus,
} from '../api/eventPayments.types.ts'

export type EventPaymentView =
  | 'UNAVAILABLE'
  | 'NO_PAYMENT_REQUIRED'
  | 'CONFIRMED'
  | 'AWAITING_CASH'
  | 'PROCESSING'
  | 'REFUND_REQUIRED'
  | 'REFUNDED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'RETRY'
  | 'SELECT_METHOD'
  | 'BLOCKED'

export function eventPaymentStatusLabel(
  status: PaymentStatus,
): string {
  switch (status) {
    case 'AWAITING_CASH':
      return 'Awaiting cash payment'

    case 'PROCESSING':
      return 'Payment processing'

    case 'CONFIRMED':
      return 'Payment confirmed'

    case 'FAILED':
      return 'Payment unsuccessful'

    case 'EXPIRED':
      return 'Payment expired'

    case 'REFUND_REQUIRED':
      return 'Refund required'

    case 'REFUNDED':
      return 'Refund completed'

    default:
      return 'Payment status unavailable'
  }
}

export function eventAttemptStatusLabel(
  status: PaymentAttemptStatus,
): string {
  switch (status) {
    case 'INITIATED':
      return 'Initiated'

    case 'PROCESSING':
      return 'Processing'

    case 'SUCCEEDED':
      return 'Successful'

    case 'FAILED':
      return 'Unsuccessful'

    case 'EXPIRED':
      return 'Expired'

    case 'UNKNOWN':
      return 'Awaiting reconciliation'

    case 'LATE_SUCCESS_REFUND_REQUIRED':
      return 'Late payment — refund required'

    case 'REFUNDED':
      return 'Refunded'

    default:
      return 'Status unavailable'
  }
}

export function eventRefundStatusLabel(
  status: EventRefundStatus,
): string {
  switch (status) {
    case 'REQUIRED':
      return 'Refund required'

    case 'PROCESSING':
      return 'Refund processing'

    case 'COMPLETED':
      return 'Refund completed'

    case 'FAILED':
      return 'Refund requires attention'

    case 'EXPIRED':
      return 'Refund window expired'
  }
}

export function isUnresolvedEventAttempt(
  status: PaymentAttemptStatus,
): boolean {
  return (
    status === 'INITIATED' ||
    status === 'PROCESSING' ||
    status === 'UNKNOWN' ||
    status === 'LATE_SUCCESS_REFUND_REQUIRED'
  )
}

export function resolveEventPaymentView(
  registration: EventRegistration | null,
  history: EventPaymentHistory | null,
): EventPaymentView {
  if (
    !registration ||
    !history ||
    registration.id !== history.registrationId ||
    registration.generation !== history.generation ||
    registration.status !== history.registrationStatus ||
    registration.paymentStatus !== history.paymentStatus
  ) {
    return 'UNAVAILABLE'
  }

  const payments = history.payments.filter(
    payment =>
      payment.generation ===
      registration.generation,
  )

  const unresolvedRefund =
    history.payments.some(
      payment =>
        payment.status === 'REFUND_REQUIRED' ||
        (
          payment.refund !== null &&
          (
            payment.refund.status === 'REQUIRED' ||
            payment.refund.status === 'PROCESSING' ||
            payment.refund.status === 'FAILED'
          )
        ),
    )

  if (unresolvedRefund) {
    return 'REFUND_REQUIRED'
  }

  const unresolvedAttempt =
    history.payments.some(
      payment =>
        payment.attempts.some(
          attempt =>
            isUnresolvedEventAttempt(
              attempt.status,
            ),
        ),
    )

  if (
    unresolvedAttempt ||
    history.payments.some(
      payment => payment.status === 'PROCESSING',
    )
  ) {
    return 'PROCESSING'
  }

  if (
    registration.status === 'CONFIRMED' &&
    (
      registration.participationType ===
        'ORGANIZER' ||
      registration.paymentStatus ===
        'NOT_REQUIRED'
    )
  ) {
    return 'NO_PAYMENT_REQUIRED'
  }

  if (
    registration.status === 'CONFIRMED' &&
    registration.paymentStatus === 'PAID'
  ) {
    return payments.some(
      payment => payment.status === 'CONFIRMED',
    )
      ? 'CONFIRMED'
      : 'UNAVAILABLE'
  }

  if (
    registration.paymentStatus === 'REFUNDED'
  ) {
    return 'REFUNDED'
  }

  if (registration.status === 'EXPIRED') {
    return 'EXPIRED'
  }

  if (registration.status === 'CANCELLED') {
    return 'CANCELLED'
  }

  if (
    registration.status !== 'PENDING_PAYMENT' ||
    registration.participationType !== 'ATTENDEE' ||
    Number(registration.amountDue) <= 0
  ) {
    return 'BLOCKED'
  }

  if (
    payments.some(
      payment =>
        payment.method === 'IN_PERSON' &&
        payment.status === 'AWAITING_CASH',
    )
  ) {
    return 'AWAITING_CASH'
  }

  if (
    history.payments.some(
      payment =>
        payment.status === 'AWAITING_CASH' ||
        payment.status === 'CONFIRMED',
    )
  ) {
    return 'BLOCKED'
  }

  if (!registration.canPay) {
    return 'BLOCKED'
  }

  if (
    registration.paymentStatus === 'FAILED' ||
    payments.some(
      payment => payment.status === 'FAILED',
    )
  ) {
    return 'RETRY'
  }

  return 'SELECT_METHOD'
}