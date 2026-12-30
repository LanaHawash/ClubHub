import { useEffect } from 'react'
import type { EventRegistration } from '../api/eventRegistrations.types'
import type { EventPaymentHistory } from '../api/eventPayments.types'
import { getEventPaymentHistory } from '../api/events'
import { useRequestState } from '../hooks/useRequestState'
import { eventPaymentStatusLabel, eventRefundStatusLabel } from '../utils/eventPaymentPresentation'
import {
  hasPendingEventObligation,
  isVisibleEventPayment,
  hasOutstandingEventPayment,
} from '../utils/eventStudentPaymentVisibility'

import {
  getEventPaymentDates,
  matchesPaymentMonth,
  formatMonth,
  getPaymentMonth,
} from '../utils/studentPaymentMonths'
import { formatStudentEventDate } from '../utils/studentEventPresentation'

type Props = {
  accessToken: string
  registrations: EventRegistration[]
  onOpen: (id: string) => void
  selectedMonth?: number
  onEarliestMonthChange?: (
  month: number | null,
) => void
}

export default function StudentEventPaymentSummary({
  accessToken,
  registrations,
  onOpen,
  selectedMonth,
  onEarliestMonthChange,
}: Props) {
  const key = JSON.stringify([accessToken, registrations.map(r => [r.id, r.generation, r.status, r.paymentStatus])])
  const { data, loading, succeed } = useRequestState<{
    histories: EventPaymentHistory[]
    errors: { id: string; message: string }[]
  }>(key)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const histories: EventPaymentHistory[] = []
      const errors: { id: string; message: string }[] = []
      let next = 0
      await Promise.all(Array.from({ length: Math.min(4, registrations.length) }, async () => {
        while (!controller.signal.aborted && next < registrations.length) {
          const registration = registrations[next++]
          try {
            const history = await getEventPaymentHistory(accessToken, registration.id, controller.signal)
            if (history.registrationId !== registration.id || history.generation !== registration.generation ||
                history.registrationStatus !== registration.status || history.paymentStatus !== registration.paymentStatus) {
              throw new Error('Payment information changed. Waiting for the next refresh.')
            }
            histories.push(history)
          } catch (cause) {
            errors.push({ id: registration.id, message: cause instanceof Error ? cause.message : 'Unable to load event payments.' })
          }
        }
      }))
      if (!controller.signal.aborted) succeed({ histories, errors })
    }
    // The registration hook owns polling, focus refresh and explicit refresh.
    // Each successful registration refresh triggers one bounded history pass.
    void load()
    return () => controller.abort()
  }, [accessToken, registrations, succeed])
const eventPaymentMonths = (
  data?.histories ?? []
).flatMap(history =>
  history.payments
    .filter(isVisibleEventPayment)
    .flatMap(payment =>
      getEventPaymentDates(payment)
        .map(getPaymentMonth)
        .filter(
          (month): month is number =>
            month !== null,
        ),
    ),
)

const earliestEventMonth =
  eventPaymentMonths.length > 0
    ? eventPaymentMonths.reduce(
        (earliest, month) =>
          Math.min(earliest, month),
      )
    : null

useEffect(() => {
  if (!loading) {
    onEarliestMonthChange?.(
      earliestEventMonth,
    )
  }
}, [
  loading,
  earliestEventMonth,
  onEarliestMonthChange,
])
  const rows = registrations.flatMap(registration => {
    const history = data?.histories.find(item => item.registrationId === registration.id)
   const payments = history?.payments
  .filter(isVisibleEventPayment)
  .filter(payment =>
    selectedMonth === undefined ||
    hasOutstandingEventPayment(payment) ||
    matchesPaymentMonth(
      selectedMonth,
      ...getEventPaymentDates(payment),
    ),
  ) ?? []
    const pending = hasPendingEventObligation(registration)
    const processing = pending ? payments.find(payment =>
      payment.generation === registration.generation &&
      payment.status === 'PROCESSING' && !payment.refund && !payment.confirmedAt &&
      !payment.attempts.some(attempt => ['SUCCEEDED', 'LATE_SUCCESS_REFUND_REQUIRED', 'REFUNDED'].includes(attempt.status))
    ) : undefined
    return pending || payments.length ? [{ registration, payments: payments.filter(payment => payment !== processing), pending, processing }] : []
  })
  const errors = data?.errors ?? []
  return (
    <div className="mt-5 rounded-3xl border border-ink/10 bg-card p-5">
      <h3 className="font-display text-2xl">Event payments</h3>
      <p className="text-xs text-ink-2">
  {selectedMonth === undefined
    ? 'All dates'
    : formatMonth(selectedMonth)}
  {' · Select an event to view its registration and payment details.'}
</p>

{selectedMonth !== undefined && (
  <p className="mt-1 text-xs text-ink-2">
    Outstanding payments and unresolved refunds remain visible across months.
  </p>
)}
      {loading && <p role="status" className="mt-2 text-sm">Loading event payments…</p>}
      {errors.map(error => <p key={error.id} role="alert" className="mt-2 text-sm">{registrations.find(registration => registration.id === error.id)?.event.title}: <span>{error.message}</span></p>)}
      {!loading && !errors.length && !rows.length && (
  <p className="mt-3 text-sm text-ink-2">
    {selectedMonth === undefined
      ? 'No event payments.'
      : `No event payments in ${formatMonth(selectedMonth)}.`}
  </p>
)}
      <ul id="event-payments" className="mt-3 divide-y divide-ink/10">
        {rows.map(({ registration, payments, pending, processing }) => (
          <li key={registration.id} className="py-3">
            <a href="#student-event-registrations" className="font-semibold hover:underline" onClick={event => { event.preventDefault(); onOpen(registration.id) }}>{registration.event.title}</a>
            {pending && <p className="text-sm">{registration.amountDue} {registration.currency} · {processing ? eventPaymentStatusLabel(processing.status) : 'Payment pending'}{registration.paymentDeadlineAt && ` · Due ${formatStudentEventDate(registration.paymentDeadlineAt)}`}</p>}
            {payments.map(payment => <p key={payment.id} className="text-sm text-ink-2">{payment.amount} {payment.currency} · {payment.refund ? eventRefundStatusLabel(payment.refund.status) : eventPaymentStatusLabel(payment.status)}{payment.generation !== registration.generation ? ' · Previous registration' : ''}</p>)}
          </li>
        ))}
      </ul>
    </div>
  )
}
