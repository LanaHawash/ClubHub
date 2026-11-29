import {
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

import { useState } from 'react'

import type { ReactNode } from 'react'

type RegistrationWindow = {
  id: string
  opensAt: string
  closesAt: string
  closedAt: string | null
  canceledAt: string | null
}

type Props<T extends RegistrationWindow> = {
  windows: T[]

  renderWindow: (window: T) => ReactNode
}

const TIME_ZONE = 'Asia/Hebron'

function getMonthIndex(value: Date) {
  const parts =
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: 'numeric',
    }).formatToParts(value)

  const year = Number(
    parts.find(part => part.type === 'year')?.value,
  )

  const month = Number(
    parts.find(part => part.type === 'month')?.value,
  )

  return year * 12 + month - 1
}

function getMonthLabel(monthIndex: number) {
  const year = Math.floor(monthIndex / 12)

  const month = monthIndex % 12

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(
    new Date(Date.UTC(year, month, 15)),
  )
}

function intersectsMonth(
  registrationWindow: RegistrationWindow,
  monthIndex: number,
) {
  const start =
    new Date(registrationWindow.opensAt)

  const scheduledEnd =
    new Date(registrationWindow.closesAt)

  /*
   * An early closure ends actual availability
   * before its originally scheduled closing date.
   */
  const effectiveEnd =
    registrationWindow.closedAt
      ? new Date(
          Math.min(
            scheduledEnd.getTime(),
            new Date(
              registrationWindow.closedAt,
            ).getTime(),
          ),
        )
      : scheduledEnd

  /*
   * Registration ends at an exclusive boundary.
   *
   * A window ending at midnight on December 1
   * belongs to November, not December.
   */
  const lastIncludedInstant =
    new Date(
      effectiveEnd.getTime() - 1,
    )

  const firstMonth =
    getMonthIndex(start)

  /*
   * Preserve canceled scheduled windows in
   * their original scheduled month range.
   */
  const lastMonth = Math.max(
    firstMonth,
    getMonthIndex(lastIncludedInstant),
  )

  return (
    monthIndex >= firstMonth &&
    monthIndex <= lastMonth
  )
}

export default function RegistrationPeriodMonth<
  T extends RegistrationWindow,
>({
  windows,
  renderWindow,
}: Props<T>) {
  const currentMonth =
    getMonthIndex(new Date())

  const [selectedMonth, setSelectedMonth] =
    useState(currentMonth)

  const monthIndexes =
    windows.flatMap(window => [
      getMonthIndex(
        new Date(window.opensAt),
      ),

      getMonthIndex(
        new Date(
          new Date(window.closesAt).getTime() - 1,
        ),
      ),
    ])

  const earliestMonth =
    Math.min(currentMonth, ...monthIndexes)

  const latestMonth =
    Math.max(currentMonth, ...monthIndexes)

  const month = Math.max(
    earliestMonth,
    Math.min(selectedMonth, latestMonth),
  )

 const visibleWindows =
  windows
    .filter(window =>
      intersectsMonth(window, month),
    )
    .sort(
      (a, b) =>
        new Date(a.opensAt).getTime() -
        new Date(b.opensAt).getTime(),
    )

  return (
    <div className="mt-6">

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">

        <h3 className="font-semibold">
          Registration periods
        </h3>

        <div className="flex items-center gap-1">

          <button
            type="button"
            aria-label="Previous registration month"
            disabled={month <= earliestMonth}
            onClick={() => {
              setSelectedMonth(month - 1)
            }}
            className="grid size-8 place-items-center rounded-full border border-ink/15 transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft size={16} />
          </button>

          <span className="min-w-32 px-2 text-center text-sm font-semibold">
            {getMonthLabel(month)}
          </span>

          <button
            type="button"
            aria-label="Next registration month"
            disabled={month >= latestMonth}
            onClick={() => {
              setSelectedMonth(month + 1)
            }}
            className="grid size-8 place-items-center rounded-full border border-ink/15 transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight size={16} />
          </button>

        </div>

      </div>

      {visibleWindows.length === 0 ? (

        <p className="rounded-xl border border-dashed border-ink/15 px-4 py-5 text-center text-sm text-ink-2">

          {windows.length === 0
            ? 'No registration windows recorded.'
            : 'No registration periods for this month.'}

        </p>

      ) : (

        <div
  key={month}
  className={
    visibleWindows.length > 2
      ? 'registration-period-scroll max-h-[24rem] space-y-3 overflow-y-auto overscroll-contain pr-3'
      : 'space-y-3'
  }
  tabIndex={visibleWindows.length > 2 ? 0 : undefined}
  aria-label="Registration periods for the selected month"
>

  {visibleWindows.map(renderWindow)}

</div>

      )}

    </div>
  )
}