import type { StudentMembershipApplication } from '../api/membership.types.ts'

// Presentation only: never remove records from the API or financial history.
export function isVisibleStudentPayment(
  application: StudentMembershipApplication,
): boolean {
  const payment = application.payment
  const attempt = payment?.latestAttempt?.status

  if (application.paymentHistory?.some(item =>
    item.confirmedAt || ['CONFIRMED', 'REFUND_REQUIRED', 'REFUNDED', 'PROCESSING'].includes(item.status) ||
    item.attempts.some(attempt => ['SUCCEEDED', 'LATE_SUCCESS_REFUND_REQUIRED', 'REFUNDED', 'UNKNOWN', 'PROCESSING', 'INITIATED'].includes(attempt.status)))) return true

  if (payment?.confirmedAt || application.paidAt ||
      payment?.status === 'CONFIRMED' ||
      payment?.status === 'REFUND_REQUIRED' ||
      payment?.status === 'REFUNDED' ||
      payment?.status === 'PROCESSING' ||
      attempt === 'SUCCEEDED' ||
      attempt === 'LATE_SUCCESS_REFUND_REQUIRED' ||
      attempt === 'REFUNDED' || attempt === 'UNKNOWN' ||
      attempt === 'PROCESSING' || attempt === 'INITIATED') {
    return true
  }

  return application.status === 'PENDING_PAYMENT' ||
    application.status === 'PAYMENT_PROCESSING' ||
    application.status === 'PAID'
}
