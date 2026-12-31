import {
  useCallback,
  useEffect,
  useState,
} from 'react'
import type { ReactNode } from 'react'

import { Chip } from './FigmaUI'
import { ClubTile, MonthPicker, NothingHere, SectionHeading } from './DashboardParts'
import PaymentCards from './PaymentCards'

import type {
  StudentMembershipApplication,
} from '../api/membership.types'

import {
  getMonthIndex,
  formatMonth,
  getPaymentMonth,
  matchesPaymentMonth,
  getMembershipPaymentDates,
} from '../utils/studentPaymentMonths'
import { eventAttemptStatusLabel } from '../utils/eventPaymentPresentation'
import { membershipPaymentCards } from '../utils/membershipPaymentCards'
import { cx } from '../utils/uiStyles'

type Props = {
  applications: StudentMembershipApplication[]
  onClub: (clubId: string) => void
 children?: (
  selectedMonth: number,
  onEarliestMonthChange: (month: number | null) => void,
  onOpenCountChange: (count: number) => void,
) => ReactNode
}

const historyStatuses = {
  PAID: { label: 'Confirmed', chip: 'bg-mint text-[#16342a]', bar: 'bg-[#5fbf9b]' },
  CANCELED: { label: 'Cancelled', chip: 'bg-rose text-white', bar: 'bg-rose' },
  EXPIRED: { label: 'Expired', chip: 'bg-paper-2 text-ink-2', bar: 'bg-[#b9b1a2]' },
}

type ClosedApplication = StudentMembershipApplication & {
  status: keyof typeof historyStatuses
}

function isClosed(
  application: StudentMembershipApplication,
): application is ClosedApplication {
  return application.status in historyStatuses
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

function formatDay(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

/** One phrase per kind of try, such as "online, unsuccessful, 2 times". */
function describeTries(application: StudentMembershipApplication) {
  const counts = new Map<string, number>()
  for (const payment of application.paymentHistory ?? []) {
    for (const attempt of payment.attempts) {
      if (attempt.status === 'SUCCEEDED') continue
      const text = `${payment.method === 'ONLINE' ? 'Online' : 'In person'}: ${eventAttemptStatusLabel(attempt.status).toLowerCase()}`
      counts.set(text, (counts.get(text) ?? 0) + 1)
    }
  }
  return [...counts].map(([text, count]) => count > 1 ? `${text}, ${count} times` : text)
}

function HistoryRow({ application }: { application: ClosedApplication }) {
  const status = historyStatuses[application.status]
  const details = [
    `${application.feeType === 'RENEWAL' ? 'Renewal' : 'First time'}, ${formatAmount(application.quotedAmount, application.currency)}`,
    application.kind === 'BOARD_ONBOARDING' ? 'Board nomination' : null,
    application.endReason === 'SUPERSEDED_BY_BOARD_NOMINATION'
      ? 'Replaced by your board nomination'
      : null,
    ...describeTries(application),
  ].filter(Boolean).join('. ')

  return (
    <li className="flex items-center gap-3.5 border-t border-ink/10 py-[9px]">
      <span aria-hidden="true" className={cx('h-[38px] w-1.5 shrink-0 rounded-full', status.bar)} />
      <ClubTile id={application.club.id} name={application.club.name} className="size-[38px] rounded-xl text-[13px]" />
      <p className="min-w-0 flex-1 break-words text-[15px] leading-snug">
        <strong className="block">{application.club.name}</strong>
        <span className="text-[13px] text-ink-2">{formatDay(application.submittedAt)}. {details}</span>
      </p>
      <Chip className={cx('min-w-[78px] justify-center px-3 text-[13px]', status.chip)}>{status.label}</Chip>
    </li>
  )
}

export default function MembershipApplications({
  applications,
  onClub,
  children,
}: Props) {
  const [currentMonth, setCurrentMonth] =
    useState(() => getMonthIndex(new Date()))

  const [selectedMonth, setSelectedMonth] =
    useState(() => getMonthIndex(new Date()))
    const [earliestEventMonth, setEarliestEventMonth] =
  useState<number | null>(null)

  const [tab, setTab] =
    useState<'memberships' | 'events'>('memberships')

  const [openEvents, setOpenEvents] = useState(0)
  const onOpenEventsChange = useCallback(
    (count: number) => setOpenEvents(count),
    [],
  )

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

 const earliestMonth = applications.reduce(
  (earliest, application) => {
    const dates = [
      application.submittedAt,
      ...getMembershipPaymentDates(application),
    ]

    return dates.reduce((month, date) => {
      const paymentMonth = getPaymentMonth(date)

      return paymentMonth === null
        ? month
        : Math.min(month, paymentMonth)
    }, earliest)
  },
  currentMonth,
)

  const { bills, receipts } = membershipPaymentCards(
    applications,
    selectedMonth,
    onClub,
  )

  const history = applications
    .filter(isClosed)
    .filter(application =>
      matchesPaymentMonth(selectedMonth, application.submittedAt))
    .sort((a, b) =>
      Date.parse(b.submittedAt) - Date.parse(a.submittedAt))

const earliestAvailableMonth = Math.min(
  earliestMonth,
  earliestEventMonth ?? currentMonth,
  currentMonth - 12,
)

  const events = children?.(
    selectedMonth,
    setEarliestEventMonth,
    onOpenEventsChange,
  )

  const tabs = [
    { value: 'memberships' as const, label: 'Membership payments', open: bills.length },
    { value: 'events' as const, label: 'Event payments', open: openEvents },
  ]

  return (
    <section
      id="applications-payments"
      className="min-w-0"
    >
      <SectionHeading title="Applications and payments" mini="roll" walks>
        <MonthPicker
          label="Month of payments"
          month={selectedMonth}
          first={earliestAvailableMonth}
          last={currentMonth}
          onChange={setSelectedMonth}
        />
      </SectionHeading>

      <div role="group" aria-label="Which payments" className="mb-6 flex flex-wrap gap-2">
        {tabs.map(item => (
          <button
            key={item.value}
            type="button"
            aria-pressed={tab === item.value}
            onClick={() => setTab(item.value)}
            className={cx(
              'flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors',
              tab === item.value ? 'bg-plum text-paper' : 'border border-ink/20 bg-card hover:bg-paper-2',
            )}
          >
            {item.label}
            {item.open > 0 && (
              <span className="min-w-[22px] rounded-full bg-butter px-1 text-center text-xs leading-[22px] text-ink">
                {item.open}
                <span className="sr-only"> still open</span>
              </span>
            )}
          </button>
        ))}
      </div>

      <div id="membership-payments" hidden={tab !== 'memberships'}>
        <PaymentCards
          key={selectedMonth}
          bills={bills}
          receipts={receipts}
          emptyTitle={`No receipts in ${formatMonth(selectedMonth)}`}
        />
      </div>

      {/* Stays mounted, so its open payments are counted on the tab. */}
      <div hidden={tab !== 'events'}>
        {events || (
          <p role="status" className="text-sm text-ink-2">Event payments are not here yet.</p>
        )}
      </div>

      <section className="mt-[30px] rounded-[26px] border border-ink/10 bg-card px-5 pb-3 pt-5 sm:px-6">
        <h3 className="mb-3 font-display text-[28px] leading-none">Application history</h3>
        {history.length === 0 ? (
          <NothingHere mini="dust" small title={`No applications in ${formatMonth(selectedMonth)}`} />
        ) : (
          <ul
            key={selectedMonth}
            {...(history.length > 4 ? { tabIndex: 0 } : {})}
            aria-label="Application history"
            className={cx(history.length > 4 && 'gold-scroll max-h-[292px] overflow-y-auto overscroll-contain pr-2')}
          >
            {history.map(application => (
              <HistoryRow key={application.id} application={application} />
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
