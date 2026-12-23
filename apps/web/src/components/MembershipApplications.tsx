import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
} from 'lucide-react'

import { Btn, Chip } from './FigmaUI'

import type {
  StudentMembershipApplication,
} from '../api/membership.types'

import { isVisibleStudentPayment } from '../utils/studentPaymentVisibility'

type Props = {
  applications: StudentMembershipApplication[]
  onClub: (clubId: string) => void
}

type ApplicationPresentation = {
  label: string
  color: string
  action: string
}

function getPresentation(
  application: StudentMembershipApplication,
): ApplicationPresentation {
  const payment = application.payment

  if (payment?.status === 'REFUND_REQUIRED') {
    return {
      label: 'Refund pending',
      color: 'bg-rose-soft text-ink',
      action: 'View club',
    }
  }

  if (payment?.status === 'REFUNDED') {
    return {
      label: 'Refunded',
      color: 'bg-ink/10',
      action: 'View club',
    }
  }

  if (application.status === 'PAID') {
    return {
      label: 'Paid',
      color: 'bg-mint text-[#16342a]',
      action: 'View club',
    }
  }

  if (application.status === 'EXPIRED') {
    return {
      label: 'Expired',
      color: 'bg-ink/10',
      action: 'View club',
    }
  }

  if (application.status === 'CANCELED') {
    return {
      label: 'Canceled',
      color: 'bg-ink/10',
      action: 'View club',
    }
  }

  if (application.status === 'PAYMENT_PROCESSING') {
    return {
      label:
        payment?.latestAttempt?.status === 'UNKNOWN'
          ? 'Awaiting confirmation'
          : 'Processing',

      color: 'bg-butter text-ink',
      action: 'View payment status',
    }
  }

  if (payment?.status === 'AWAITING_CASH') {
    return {
      label: 'Awaiting payment',
      color: 'bg-butter text-ink',
      action: 'View instructions',
    }
  }

  if (payment?.status === 'FAILED') {
    return {
      label: 'Payment failed',
      color: 'bg-rose-soft text-ink',
      action: 'Retry payment',
    }
  }

  return {
    label: 'Awaiting payment',
    color: 'bg-butter text-ink',
    action: 'Continue payment',
  }
}

function formatAmount(
  amount: string,
  currency: string,
) {
  return `${Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function getPaymentMethod(
  application: StudentMembershipApplication,
) {
  switch (application.payment?.method) {
    case 'ONLINE':
      return 'online'

    case 'IN_PERSON':
      return 'in person'

    default:
      return 'payment method not selected'
  }
}

/*
 * Represent each calendar month as a sequential number.
 * This makes navigation across different years simple.
 */
function getMonthIndex(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date)

  const year = Number(
    parts.find(part => part.type === 'year')?.value,
  )

  const month = Number(
    parts.find(part => part.type === 'month')?.value,
  )

  return year * 12 + month - 1
}

function formatMonth(index: number) {
  const year = Math.floor(index / 12)

  const month = index % 12

  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(
    new Date(Date.UTC(year, month, 1)),
  )
}

export default function MembershipApplications({
  applications,
  onClub,
}: Props) {
  const [currentMonth, setCurrentMonth] =
    useState(() => getMonthIndex(new Date()))

  const [selectedMonth, setSelectedMonth] =
    useState(() => getMonthIndex(new Date()))

  const listRef = useRef<HTMLUListElement>(null)

  const [listHeight, setListHeight] =
    useState<number | undefined>(undefined)

  /*
   * Move to the new calendar month automatically
   * if the student was viewing the current month.
   *
   * Preserve historical month selection.
   */
  useEffect(() => {
    function updateCurrentMonth() {
      const nextMonth = getMonthIndex(new Date())

      if (nextMonth !== currentMonth) {
        setSelectedMonth(previous =>
          previous === currentMonth
            ? nextMonth
            : previous,
        )

        setCurrentMonth(nextMonth)
      }
    }

    const interval = window.setInterval(
      updateCurrentMonth,
      60_000,
    )

    document.addEventListener(
      'visibilitychange',
      updateCurrentMonth,
    )

    return () => {
      window.clearInterval(interval)

      document.removeEventListener(
        'visibilitychange',
        updateCurrentMonth,
      )
    }
  }, [currentMonth])

  const paymentApplications = applications.filter(isVisibleStudentPayment)

  const earliestMonth = applications.reduce(
    (earliest, application) =>
      Math.min(
        earliest,
        getMonthIndex(
          new Date(application.submittedAt),
        ),
      ),
    currentMonth,
  )

  const visibleApplications = paymentApplications
    .filter(
      application =>
        getMonthIndex(
          new Date(application.submittedAt),
        ) === selectedMonth,
    )
    .sort(
      (a, b) =>
        new Date(b.submittedAt).getTime() -
        new Date(a.submittedAt).getTime(),
    )

  const historicalApplications = applications.filter(application =>
    !isVisibleStudentPayment(application) &&
    getMonthIndex(new Date(application.submittedAt)) === selectedMonth)

  const canGoBack =
    selectedMonth > earliestMonth

  const canGoForward =
    selectedMonth < currentMonth

  /*
   * Measure the first three rows instead of assuming
   * a fixed height. Some payment rows contain
   * more information than others.
   */
  useEffect(() => {
    const list = listRef.current

    if (
      !list ||
      visibleApplications.length <= 3
    ) {
      setListHeight(undefined)
      return
    }

    function measure() {
      if (!list) return

      const thirdRow = list.children[2]

      if (!(thirdRow instanceof HTMLElement)) {
        return
      }

      const top =
        list.getBoundingClientRect().top

      const bottom =
        thirdRow.getBoundingClientRect().bottom

      setListHeight(
        Math.ceil(
          bottom - top + list.scrollTop + 1,
        ),
      )
    }

    const observer = new ResizeObserver(measure)

    Array.from(list.children)
      .slice(0, 3)
      .forEach(child => observer.observe(child))

    measure()

    return () => observer.disconnect()
  }, [
    selectedMonth,
    visibleApplications.length,
    applications,
  ])

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0
    }
  }, [selectedMonth])

  return (
    <>
    <section className="min-w-0">

      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">

        <h2 className="font-display text-4xl">
          Applications &amp; payments
        </h2>

        <div className="flex items-center gap-2 rounded-full border border-ink/10 bg-card p-1">

          <button
            type="button"
            aria-label="Previous month"
            title="Previous month"
            disabled={!canGoBack}
            onClick={() => {
              setSelectedMonth(
                previous => previous - 1,
              )
            }}
            className="grid size-8 place-items-center rounded-full transition hover:bg-lilac/50 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>

          <span
            aria-live="polite"
            className="min-w-[110px] text-center text-sm font-semibold"
          >
            {formatMonth(selectedMonth)}
          </span>

          <button
            type="button"
            aria-label="Next month"
            title="Next month"
            disabled={!canGoForward}
            onClick={() => {
              setSelectedMonth(
                previous => previous + 1,
              )
            }}
            className="grid size-8 place-items-center rounded-full transition hover:bg-lilac/50 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>

        </div>

      </div>

      <div className="overflow-hidden rounded-3xl border border-ink/10 bg-card">

        <ul
          ref={listRef}
          style={{
            maxHeight:
              visibleApplications.length > 3
                ? listHeight ?? 420
                : undefined,
          }}
          className={`divide-y divide-ink/10 ${
            visibleApplications.length > 3
              ? 'payment-history-scroll overflow-y-auto overscroll-contain'
              : ''
          }`}
        >

          {visibleApplications.length === 0 && (
            <li className="p-8 text-center text-sm text-ink-2">
              No applications or payments in{' '}
              {formatMonth(selectedMonth)}.
            </li>
          )}

          {visibleApplications.map(application => {
            const presentation =
              getPresentation(application)

            const pending =
              application.status === 'PENDING_PAYMENT' ||
              application.status === 'PAYMENT_PROCESSING'

            const isBoardOnboarding =
              application.kind === 'BOARD_ONBOARDING'

            const payment = application.payment

            return (
              <li
                key={application.id}
                className="flex flex-wrap items-center gap-4 p-5"
              >

                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-paper-2">
                  <CreditCard size={18} />
                </span>

                <div className="min-w-0 flex-1">

                  <p className="font-semibold">
                    {application.club.name}
                  </p>

                  <p className="text-sm text-ink-2">
                    {formatAmount(
                      application.quotedAmount,
                      application.currency,
                    )}

                    {' · '}

                    {application.feeType === 'RENEWAL'
                      ? 'Renewal'
                      : 'First-time'}

                    {' · '}

                    {getPaymentMethod(application)}
                  </p>

                  {isBoardOnboarding && (
                    <p className="mt-1 text-xs font-semibold text-ink-2">
                      Board nomination membership
                    </p>
                  )}

                  {pending && (
                    <p className="mt-1 text-xs text-ink-2">
                      Due{' '}
                      {formatDateTime(
                        application.paymentDeadlineAt,
                      )}
                    </p>
                  )}

                  {application.status ===
                    'PAYMENT_PROCESSING' &&
                    application.processingGraceEndsAt && (
                      <p className="mt-1 text-xs text-ink-2">
                        Confirmation window ends{' '}
                        {formatDateTime(
                          application.processingGraceEndsAt,
                        )}
                      </p>
                    )}

                  {pending &&
                    payment?.status === 'AWAITING_CASH' && (
                      <p className="mt-1 text-xs text-ink-2">
                        Pay in person to the{' '}
                        {isBoardOnboarding
                          ? 'Deanship.'
                          : 'club treasurer.'}
                      </p>
                    )}

                  {application.status === 'PAID' &&
                    payment?.confirmedAt && (
                      <p className="mt-1 text-xs text-ink-2">
                        Paid on{' '}
                        {formatDateTime(
                          payment.confirmedAt,
                        )}
                      </p>
                    )}

                  {application.paymentHistory?.filter(item => item.attempts.some(attempt =>
                    attempt.status === 'LATE_SUCCESS_REFUND_REQUIRED')).map(item => (
                    <p key={item.id} className="mt-1 text-xs text-ink-2">
                      {formatAmount(item.amount, item.currency)} · Late capture — refund reconciliation required
                    </p>
                  ))}

                  {payment?.status === 'REFUND_REQUIRED' && (
                    <p className="mt-1 text-xs text-ink-2">
                      Your payment requires refund
                      reconciliation.
                    </p>
                  )}

                  {application.endReason ===
                    'SUPERSEDED_BY_BOARD_NOMINATION' && (
                      <p className="mt-1 text-xs text-ink-2">
                        Replaced by a board nomination
                        membership application.
                      </p>
                    )}

                </div>

               <Chip className={presentation.color}>
  {presentation.label}
</Chip>

                <Btn
                  type="button"
                  size="sm"
                  v="ghost"
                  onClick={() => {
                    onClub(application.clubId)
                  }}
                >
                  {presentation.action}
                </Btn>

              </li>
            )
          })}

        </ul>

        {visibleApplications.length > 3 && (
          <div className="border-t border-ink/10 px-5 py-3 text-center text-xs text-ink-2">

            {visibleApplications.length} applications this month.
            Scroll to view more.

          </div>
        )}

      </div>

    </section>
    {historicalApplications.length > 0 && (
      <section className="mt-5 rounded-3xl border border-ink/10 bg-card p-5">
        <h3 className="font-display text-2xl">Application history</h3>
        <p className="text-xs text-ink-2">{formatMonth(selectedMonth)}</p>
        <ul className="divide-y divide-ink/10">
          {historicalApplications.map(application => (
            <li key={application.id} className="py-3">
              <p className="font-semibold">{application.club.name}</p>
              <p className="text-sm text-ink-2">{getPresentation(application).label} · {formatDateTime(application.submittedAt)}</p>
              {application.paymentHistory?.flatMap(item => item.attempts.map(attempt => (
                <p key={attempt.id} className="text-xs text-ink-2">{item.method === 'ONLINE' ? 'Online' : 'In person'} · {attempt.status === 'FAILED' ? 'Unsuccessful' : attempt.status}</p>
              )))}
            </li>
          ))}
        </ul>
      </section>
    )}
    </>
  )
}