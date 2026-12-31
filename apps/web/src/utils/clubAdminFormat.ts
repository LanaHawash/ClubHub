import type { ClubEventFinancialItem, ClubFinancesResponse } from '../api/clubFinances.types.ts'

/** Reads an API amount. Missing amounts count as zero. */
export function toAmount(value: string | number | null | undefined): number {
  const amount = Number(value ?? 0)
  return Number.isFinite(amount) ? amount : 0
}

/** Removes floating point noise after adding API amounts together. */
export function roundAmount(value: number): number {
  return Math.round(value * 100) / 100
}

/** "1,250" or "12.5", without the currency. */
export function amountText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return toAmount(value)
    .toLocaleString('en-US', { maximumFractionDigits: 2 })
    .replace('-', '−')
}

/** How a year's result reads, next to what the club holds from all years. */
export function yearResult(report: ClubFinancesResponse | null | undefined) {
  if (!report) return { leftLabel: 'This year', leftNote: 'ILS' }
  const { year, currentYear } = report.reportingPeriod
  const now = year === currentYear
  const leftNote = toAmount(report.balance.amount) < 0
    ? toAmount(report.treasury.amount) < 0 ? 'ILS, more spent than came in' : 'ILS, paid from the treasury'
    : now ? 'ILS kept so far' : 'ILS kept that year'
  return { leftLabel: now ? `${year} so far` : `${year} result`, leftNote }
}

const adminDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Hebron',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function formatAdminDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : adminDate.format(date)
}

export function dateYear(value: string | null | undefined): number | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    year: 'numeric',
  }).format(date))
}

/** Events that belong on a year's money page: held that year, or with money that year. */
export function eventsInYear(
  items: ClubEventFinancialItem[],
  year: number,
): ClubEventFinancialItem[] {
  return items
    .filter(item =>
      dateYear(item.startsAt) === year ||
      toAmount(item.grossRevenue) !== 0 ||
      toAmount(item.completedRefunds) !== 0 ||
      toAmount(item.expenses) !== 0)
    .sort((a, b) => Date.parse(b.startsAt ?? '') - Date.parse(a.startsAt ?? ''))
}

export const adminInput =
  'min-h-[46px] rounded-[14px] border border-ink/25 bg-card px-4 text-[15px] outline-none transition placeholder:text-ink-2 focus:border-ink focus:ring-4 focus:ring-rose/25'
