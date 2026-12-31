import type { MembershipPaymentHistoryItem, StudentMembershipApplication } from '../api/membership.types.ts'
import type { Bill, Receipt } from '../components/PaymentCards.tsx'
import {
  hasOutstandingMembershipObligation,
  isVisibleStudentPayment,
} from './studentPaymentVisibility.ts'
import { getMembershipPaymentDates, matchesPaymentMonth } from './studentPaymentMonths.ts'

export function formatPaymentMoment(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function formatPaymentDay(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value))
}

const isPending = (application: StudentMembershipApplication) =>
  application.status === 'PENDING_PAYMENT' ||
  application.status === 'PAYMENT_PROCESSING'

function method(application: StudentMembershipApplication) {
  switch (application.payment?.method) {
    case 'ONLINE': return 'online'
    case 'IN_PERSON': return 'in person'
    default: return null
  }
}

function about(application: StudentMembershipApplication) {
  return [
    application.kind === 'BOARD_ONBOARDING' ? 'Board nomination membership' : null,
    application.feeType === 'RENEWAL' ? 'Renewal' : 'First time',
  ].filter(Boolean).join(', ')
}

function pendingBill(
  application: StudentMembershipApplication,
  onClub: (clubId: string) => void,
): Bill {
  const { payment } = application
  const go = () => onClub(application.clubId)
  const due = formatPaymentMoment(application.paymentDeadlineAt)
  const cash = payment?.status === 'AWAITING_CASH'
  const common = {
    key: application.id,
    club: application.club,
    title: application.club.name,
    about: `${about(application)}, ${method(application) ?? 'no method chosen yet'}`,
    amount: application.quotedAmount,
    currency: application.currency,
    more: { label: 'View club', onClick: go },
  }

  if (application.status === 'PAYMENT_PROCESSING') {
    return {
      ...common,
      state: 'confirming',
      line: application.processingGraceEndsAt
        ? `You will know by ${formatPaymentMoment(application.processingGraceEndsAt)}`
        : 'Your payment is being checked',
      action: { label: 'View payment status', onClick: go },
    }
  }

  if (cash) {
    return {
      ...common,
      state: 'pay',
      line: application.kind === 'BOARD_ONBOARDING'
        ? `Pay at the Deanship by ${due}`
        : `Pay the club treasurer by ${due}`,
      action: { label: 'View instructions', onClick: go },
    }
  }

  if (payment?.status === 'FAILED') {
    return {
      ...common,
      state: 'failed',
      line: `You can try until ${due}`,
      action: { label: 'Retry payment', onClick: go },
    }
  }

  return {
    ...common,
    state: 'pay',
    line: `Pay before ${due}`,
    action: { label: 'Continue payment', onClick: go },
  }
}

/** Turns the student's membership applications into open bills and receipts. */
export function membershipPaymentCards(
  applications: StudentMembershipApplication[],
  selectedMonth: number,
  onClub: (clubId: string) => void,
): { bills: Bill[]; receipts: Receipt[] } {
  const bills: Bill[] = []
  const receipts: Receipt[] = []

  const newestFirst = applications
    .filter(isVisibleStudentPayment)
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))

  for (const application of newestFirst) {
    const { payment } = application
    const go = () => onClub(application.clubId)
    const outstanding = hasOutstandingMembershipObligation(application)
    const refund = {
      state: 'refund' as const,
      club: application.club,
      title: application.club.name,
      currency: application.currency,
      line: 'Your refund is being arranged',
      more: { label: 'View club', onClick: go },
    }

    if (isPending(application)) bills.push(pendingBill(application, onClub))

    // Money that is owed back stays open, whatever became of the application.
    const isLate = (item: MembershipPaymentHistoryItem) =>
      item.attempts.some(attempt => attempt.status === 'LATE_SUCCESS_REFUND_REQUIRED')
    const owed = (application.paymentHistory ?? []).filter(item =>
      item.status === 'REFUND_REQUIRED' || isLate(item))

    for (const item of owed) {
      bills.push({
        ...refund,
        key: `${application.id}:${item.id}`,
        about: isLate(item) ? 'Paid after the deadline' : about(application),
        amount: item.amount,
        currency: item.currency,
      })
    }

    if (payment?.status === 'REFUND_REQUIRED' && !owed.some(item => item.id === payment.id)) {
      bills.push({
        ...refund,
        key: `${application.id}:refund`,
        about: about(application),
        amount: payment.amount ?? application.quotedAmount,
      })
    } else if (outstanding && !isPending(application) && owed.length === 0) {
      bills.push({
        ...refund,
        key: `${application.id}:open`,
        state: 'confirming',
        about: about(application),
        amount: application.quotedAmount,
        line: 'Your payment is being checked',
      })
    }

    const settled =
      !isPending(application) &&
      payment?.status !== 'REFUND_REQUIRED' &&
      (application.status === 'PAID' || payment?.status === 'REFUNDED' || !outstanding)

    if (settled && matchesPaymentMonth(selectedMonth, ...getMembershipPaymentDates(application))) {
      const refunded = payment?.status === 'REFUNDED'
      const paidAt = payment?.confirmedAt ?? application.paidAt
      const stamp = refunded
        ? 'Refunded'
        : application.status === 'PAID'
          ? 'Paid'
          : application.status === 'EXPIRED' ? 'Expired' : 'Cancelled'
      const dates = getMembershipPaymentDates(application)
      const date = stamp === 'Paid' ? paidAt : dates.at(-1)
      const how = method(application)

      receipts.push({
        key: application.id,
        stamp,
        club: application.club,
        title: application.club.name,
        about: application.endReason === 'SUPERSEDED_BY_BOARD_NOMINATION'
          ? 'Replaced by your board nomination'
          : about(application),
        amount: application.quotedAmount,
        currency: application.currency,
        method: how ? how[0].toUpperCase() + how.slice(1) : 'Not chosen',
        date: date ?? null,
        more: { label: 'View club', onClick: go },
      })
    }
  }

  return { bills, receipts }
}
