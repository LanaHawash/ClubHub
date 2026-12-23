import type { EventRegistration } from '../api/eventRegistrations.types.ts'
import type { EventPaymentHistoryItem } from '../api/eventPayments.types.ts'
import { isUnresolvedEventAttempt } from './eventPaymentPresentation.ts'

// Keep financial evidence across registration generations. An unpaid failed
// attempt alone is not a transaction to display in the primary panel.
export function isVisibleEventPayment(payment: EventPaymentHistoryItem): boolean {
  return Boolean(payment.confirmedAt || payment.refund ||
    ['CONFIRMED', 'REFUND_REQUIRED', 'REFUNDED', 'PROCESSING'].includes(payment.status) ||
    payment.attempts.some(attempt => isUnresolvedEventAttempt(attempt.status) ||
      attempt.status === 'SUCCEEDED' || attempt.status === 'REFUNDED'))
}

export function hasPendingEventObligation(registration: EventRegistration): boolean {
  return registration.status === 'PENDING_PAYMENT' &&
    registration.participationType === 'ATTENDEE' && Number(registration.amountDue) > 0
}
