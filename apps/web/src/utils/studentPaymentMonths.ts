import type {
  StudentMembershipApplication,
} from '../api/membership.types.ts'
import type {
  EventPaymentHistoryItem,
} from '../api/eventPayments.types.ts'
const monthFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Hebron',
  year: 'numeric',
  month: 'numeric',
})

export function getMonthIndex(date: Date): number {
  const parts = monthFormatter.formatToParts(date)

  const year = Number(
    parts.find(part => part.type === 'year')?.value,
  )

  const month = Number(
    parts.find(part => part.type === 'month')?.value,
  )

  return year * 12 + month - 1
}

export function formatMonth(index: number): string {
  const year = Math.floor(index / 12)
  const month = index % 12

  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month, 1)))
}

export function getPaymentMonth(
  value: string | null | undefined,
): number | null {
  if (!value) return null

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return null
  }

  return getMonthIndex(date)
}

export function matchesPaymentMonth(
  selectedMonth: number,
  ...dates: (string | null | undefined)[]
): boolean {
  return dates.some(
    date => getPaymentMonth(date) === selectedMonth,
  )
}

export function getMembershipPaymentDates(
  application: StudentMembershipApplication,
): string[] {
  const dates: string[] = []

  function addDate(value: string | null | undefined) {
    if (value && getPaymentMonth(value) !== null) {
      dates.push(value)
    }
  }

  addDate(application.paidAt)
  addDate(application.payment?.confirmedAt)

  for (const payment of application.paymentHistory ?? []) {
    addDate(payment.confirmedAt)

    for (const attempt of payment.attempts) {
      if (
        attempt.status === 'SUCCEEDED' ||
        attempt.status === 'REFUNDED' ||
        attempt.status === 'LATE_SUCCESS_REFUND_REQUIRED'
      ) {
        addDate(attempt.resolvedAt)
      }
    }
  }

  if (dates.length === 0) {
    addDate(application.submittedAt)
  }

  return [...new Set(dates)]
}

export function getEventPaymentDates(
  payment: EventPaymentHistoryItem,
): string[] {
  const dates: string[] = []

  function addDate(value: string | null | undefined) {
    if (value && getPaymentMonth(value) !== null) {
      dates.push(value)
    }
  }

  addDate(payment.confirmedAt)

  addDate(payment.refund?.requestedAt)
  addDate(payment.refund?.completedAt)

  for (const attempt of payment.attempts) {
    if (
      attempt.status === 'SUCCEEDED' ||
      attempt.status === 'REFUNDED' ||
      attempt.status === 'LATE_SUCCESS_REFUND_REQUIRED'
    ) {
      addDate(attempt.resolvedAt)
    }
  }

  if (dates.length === 0) {
    addDate(payment.createdAt)
  }

  return [...new Set(dates)]
}