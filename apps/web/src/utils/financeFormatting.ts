import type {
  ConfirmedMembershipPayment,
} from '../api/clubFinances.types'

export function formatFinanceAmount(
  amount: string | null | undefined,
  currency = 'ILS',
) {
  if (
    amount === null ||
    amount === undefined
  ) {
    return '—'
  }

  return `${Number(amount).toLocaleString(
    'en-US',
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    },
  )} ${currency}`
}

export function formatFinanceDate(
  value: string | null,
) {
  if (!value) return '—'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

export function formatFinanceDateTime(
  value: string | null,
) {
  if (!value) return '—'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function getConfirmationAuthority(
  payment: ConfirmedMembershipPayment,
) {
  if (payment.method === 'ONLINE') {
    return payment.provider === 'SIMULATED'
      ? 'Simulated payment provider'
      : 'Payment provider'
  }

  if (
    payment.confirmedBy?.role === 'DEANSHIP'
  ) {
    return 'Deanship'
  }

  if (
    payment.confirmedBy?.role === 'STUDENT'
  ) {
    return 'Club administrator'
  }

  return 'Not recorded'
}