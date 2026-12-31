import type { EventPaymentHistory, EventPaymentHistoryItem, EventRefundReason } from '../api/eventPayments.types.ts'
import type { EventRegistration } from '../api/eventRegistrations.types.ts'
import type { Bill, Receipt } from '../components/PaymentCards.tsx'
import {
  hasOutstandingEventPayment,
  hasPendingEventObligation,
  isVisibleEventPayment,
} from './eventStudentPaymentVisibility.ts'
import { formatPaymentMoment } from './membershipPaymentCards.ts'
import { getEventPaymentDates, matchesPaymentMonth } from './studentPaymentMonths.ts'

const refundReasons: Record<EventRefundReason, string> = {
  VOLUNTARY: 'You withdrew',
  EVENT_CANCELLED: 'The event was cancelled',
  CAPACITY: 'All seats were taken',
  ORGANIZER_CONVERSION: 'You became an organizer',
  MATERIAL_CHANGE: 'You left after the event changed',
  LATE_CAPTURE: 'Paid after the deadline',
}

const how = (payment: EventPaymentHistoryItem) =>
  payment.method === 'ONLINE' ? 'Online' : 'In person'

/** Turns event registrations and their payment history into open bills and receipts. */
export function eventPaymentCards(
  registrations: EventRegistration[],
  histories: EventPaymentHistory[],
  selectedMonth: number | undefined,
  onOpen: (registrationId: string) => void,
): { bills: Bill[]; receipts: Receipt[] } {
  const bills: Bill[] = []
  const receipts: Receipt[] = []

  for (const registration of registrations) {
    const { event } = registration
    const go = () => onOpen(registration.id)
    const more = { label: 'View registration', onClick: go }
    const history = histories.find(item => item.registrationId === registration.id)

    const payments = history?.payments
      .filter(isVisibleEventPayment)
      .filter(payment =>
        selectedMonth === undefined ||
        hasOutstandingEventPayment(payment) ||
        matchesPaymentMonth(selectedMonth, ...getEventPaymentDates(payment)),
      ) ?? []

    const pending = hasPendingEventObligation(registration)

    // A payment on its way belongs to the open registration, so it is shown once.
    const processing = pending ? payments.find(payment =>
      payment.generation === registration.generation &&
      payment.status === 'PROCESSING' && !payment.refund && !payment.confirmedAt &&
      !payment.attempts.some(attempt => ['SUCCEEDED', 'LATE_SUCCESS_REFUND_REQUIRED', 'REFUNDED'].includes(attempt.status)),
    ) : undefined

    if (pending) {
      const cash = history?.payments.some(payment =>
        payment.generation === registration.generation && payment.status === 'AWAITING_CASH')
      const failed = registration.paymentStatus === 'FAILED'
      const due = registration.paymentDeadlineAt
        ? formatPaymentMoment(registration.paymentDeadlineAt)
        : null

      bills.push({
        key: registration.id,
        state: processing ? 'confirming' : failed && !cash ? 'failed' : 'pay',
        club: event.club,
        title: event.title,
        about: `${event.club.name}${cash ? ', in person' : ''}`,
        amount: registration.amountDue,
        currency: registration.currency,
        line: processing
          ? 'Your payment is being checked'
          : cash
            ? due ? `Pay the club by ${due}` : 'Pay the club'
            : failed
              ? due ? `You can try until ${due}` : 'You can try again'
              : due ? `Pay before ${due}` : 'Waiting for your payment',
        action: {
          label: processing
            ? 'View payment status'
            : cash ? 'View instructions' : failed ? 'Retry payment' : 'Continue payment',
          onClick: go,
        },
        more,
      })
    }

    for (const payment of payments) {
      if (payment === processing) continue

      const { refund } = payment
      const earlier = payment.generation !== registration.generation
      const about = [
        refund?.reason ? refundReasons[refund.reason] : event.club.name,
        earlier ? 'earlier registration' : null,
      ].filter(Boolean).join(', ')
      const common = {
        key: `${registration.id}:${payment.id}`,
        club: event.club,
        title: event.title,
        about,
        amount: refund?.amount ?? payment.amount,
        currency: payment.currency,
        more,
      }

      if (refund?.status === 'EXPIRED' && payment.status !== 'REFUNDED') {
        receipts.push({
          ...common,
          stamp: 'Expired',
          about: `${about}. The refund time ran out`,
          method: how(payment),
          date: refund.requestedAt ?? null,
        })
      } else if (hasOutstandingEventPayment(payment)) {
        const owed = Boolean(refund) || payment.status === 'REFUND_REQUIRED' ||
          payment.attempts.some(attempt => attempt.status === 'LATE_SUCCESS_REFUND_REQUIRED')
        bills.push({
          ...common,
          state: owed ? 'refund' : 'confirming',
          line: !owed
            ? 'Your payment is being checked'
            : refund?.status === 'PROCESSING'
              ? 'Your refund is on its way'
              : refund?.status === 'FAILED'
                ? 'Your refund needs attention'
                : 'Your refund is being arranged',
        })
      } else {
        const refunded = refund?.status === 'COMPLETED' || payment.status === 'REFUNDED'
        const paid = !refunded && (payment.status === 'CONFIRMED' || Boolean(payment.confirmedAt))
        const date = refunded
          ? refund?.completedAt ?? getEventPaymentDates(payment).at(-1)
          : payment.confirmedAt ?? getEventPaymentDates(payment).at(-1)
        receipts.push({
          ...common,
          stamp: refunded ? 'Refunded' : paid ? 'Paid' : 'Expired',
          method: how(payment),
          date: date ?? null,
        })
      }
    }
  }

  const time = (receipt: Receipt) => Date.parse(receipt.date ?? '') || 0
  receipts.sort((a, b) => time(b) - time(a))

  return { bills, receipts }
}
