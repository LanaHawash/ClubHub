import { useEffect } from 'react'
import type { EventRegistration } from '../api/eventRegistrations.types'
import type { EventPaymentHistory } from '../api/eventPayments.types'
import { getEventPaymentHistory } from '../api/events'
import { useRequestState } from '../hooks/useRequestState'
import { isVisibleEventPayment } from '../utils/eventStudentPaymentVisibility'
import { eventPaymentCards } from '../utils/eventPaymentCards'
import {
  getEventPaymentDates,
  formatMonth,
  getPaymentMonth,
} from '../utils/studentPaymentMonths'
import PaymentCards from './PaymentCards'

type Props = {
  accessToken: string
  registrations: EventRegistration[]
  onOpen: (id: string) => void
  selectedMonth?: number
  onEarliestMonthChange?: (
  month: number | null,
) => void
  onOpenCountChange?: (count: number) => void
}

export default function StudentEventPaymentSummary({
  accessToken,
  registrations,
  onOpen,
  selectedMonth,
  onEarliestMonthChange,
  onOpenCountChange,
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
  const { bills, receipts } = eventPaymentCards(
    registrations,
    data?.histories ?? [],
    selectedMonth,
    onOpen,
  )
  const openCount = bills.length

  useEffect(() => {
    onOpenCountChange?.(openCount)
  }, [openCount, onOpenCountChange])

  const errors = data?.errors ?? []

  return (
    <div>
      {loading && (
        <p role="status" className="mb-4 text-sm text-ink-2">Loading event payments…</p>
      )}
      {errors.map(error => (
        <p key={error.id} role="alert" className="mb-4 rounded-2xl bg-rose-soft px-4 py-3 text-sm text-[#6e1630]">
          {registrations.find(registration => registration.id === error.id)?.event.title}: <span>{error.message}</span>
        </p>
      ))}
      <div id="event-payments">
        <PaymentCards
          key={selectedMonth}
          bills={bills}
          receipts={receipts}
          ready={!loading && !errors.length}
          emptyTitle={selectedMonth === undefined
            ? 'No receipts yet'
            : `No receipts in ${formatMonth(selectedMonth)}`}
        />
      </div>
    </div>
  )
}
