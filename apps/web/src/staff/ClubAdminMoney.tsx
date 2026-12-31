import EmptyScene from '../components/EmptyScene'
import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ClubEventFinancialItem, ConfirmedMembershipPayment } from '../api/clubFinances.types'
import { useClubFinances } from '../hooks/useClubFinances'
import { useKept } from '../hooks/useKept'
import { useClubOverviewEvents } from '../hooks/useClubOverviewEvents'
import {
  adminInput,
  amountText,
  dateYear,
  eventsInYear,
  roundAmount,
  toAmount,
  yearResult,
} from '../utils/clubAdminFormat'
import type { OpenEvent } from '../utils/clubAdminNavigation'
import { isPastEvent } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'
import { AdminHead, Choice, DateTile, MoneyBreakdown, MoneyEquation, Pill } from './ClubAdminUI'
import TreasuryStrip from './TreasuryStrip'
import ClubFinanceHistory, { type FeeFilter } from './ClubFinanceHistory'

type Props = {
  accessToken: string
  clubId: string
  clubName: string
  onOpenEvent: OpenEvent
}

type EventStatusFilter = 'ALL' | 'PUBLISHED' | 'CANCELLED'

const STATUSES: [EventStatusFilter, string][] = [
  ['ALL', 'All'],
  ['PUBLISHED', 'Published'],
  ['CANCELLED', 'Cancelled'],
]

export function YearSwitch({ year, currentYear, loading, onYear }: {
  year: number | undefined
  currentYear: number | undefined
  loading: boolean
  onYear: (year: number) => void
}) {
  const arrow = 'grid size-11 place-items-center rounded-full transition hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-30'
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-ink/20 bg-card p-1">
      <button type="button" aria-label="Previous year" className={arrow}
        disabled={loading || !year || year <= 2000}
        onClick={() => year && onYear(year - 1)}>
        <ChevronLeft size={17} />
      </button>
      <span className="min-w-[60px] text-center font-display text-[26px] leading-none">{year ?? '—'}</span>
      <button type="button" aria-label="Next year" className={arrow}
        disabled={loading || !year || !currentYear || year >= currentYear}
        onClick={() => year && onYear(year + 1)}>
        <ChevronRight size={17} />
      </button>
    </div>
  )
}

export function EventRow({ item, registered, largest, onOpen }: {
  item: ClubEventFinancialItem
  registered: number | null | undefined
  largest: number
  onOpen: () => void
}) {
  const moneyIn = toAmount(item.netRevenue)
  const spent = toAmount(item.expenses)
  const net = roundAmount(moneyIn - spent)
  const width = (value: number) =>
    value > 0 ? `max(4px, ${(value / largest) * 100}%)` : '0%'
  return (
    <button
      type="button"
      onClick={onOpen}
      className="admin-lift flex w-full flex-wrap items-center gap-x-5 gap-y-3.5 rounded-[26px] border border-ink/10 bg-card py-3.5 pl-3.5 pr-6 text-left"
    >
      <DateTile eventId={item.eventId} date={item.startsAt} />
      <span className="min-w-0 flex-[1_1_190px]">
        <span className="block break-words text-lg font-bold">{item.title}</span>
        <span className="block text-sm text-ink-2">
          {item.status === 'CANCELLED'
            ? 'Cancelled'
            : typeof registered === 'number'
              ? `${registered} registered`
              : 'Open event'}
          {item.expensesFiledAt && ', expenses filed'}
        </span>
      </span>
      <span className="flex min-w-0 flex-[1_1_250px] flex-col gap-2 text-sm">
        {[
          { label: 'In', value: moneyIn, color: 'bg-plum' },
          { label: 'Spent', value: spent, color: 'bg-rose' },
        ].map(bar => (
          <span key={bar.label} className="flex items-center gap-2.5">
            <span className="w-[42px] text-ink-2">{bar.label}</span>
            <span className="min-w-10 flex-1">
              <span className={cx('block h-2.5 rounded-full', bar.color)} style={{ width: width(bar.value) }} />
            </span>
            <strong className="min-w-[52px] text-right">{amountText(bar.value)}</strong>
          </span>
        ))}
      </span>
      <span className="w-[116px] text-right">
        <span className={cx('block break-words font-display text-[32px] leading-none', net < 0 && 'text-rose')}>
          {net > 0 ? '+' : ''}{amountText(net)}
        </span>
        <span className="mt-1 block text-[13px] text-ink-2">
          {net > 0 ? 'ILS kept' : net < 0 ? 'ILS from the club' : 'even'}
        </span>
      </span>
    </button>
  )
}

function MembershipCard({ renewal, payments, total, active, onSelect }: {
  renewal: boolean
  payments: ConfirmedMembershipPayment[]
  total: number
  active: boolean
  onSelect: () => void
}) {
  const fees = new Set(payments.map(payment => toAmount(payment.amount)))
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cx(
        'admin-lift min-w-0 flex-[1_1_340px] rounded-[28px] px-7 py-6 text-left',
        renewal ? 'bg-butter text-ink' : 'bg-[#22335a] text-paper',
      )}
    >
      <span className={cx('block font-display text-[32px] italic leading-none', renewal ? 'text-rose' : 'text-butter')}>
        {renewal ? 'Renewals' : 'First-time members'}
      </span>
      <span className="mt-5 flex items-baseline gap-3">
        <span className="font-display text-[80px] leading-none">{payments.length}</span>
        <span className="text-[17px]">
          {payments.length === 1 ? 'person' : 'people'} {renewal ? 'stayed' : 'joined'}
        </span>
      </span>
      <span className={cx('mt-4 flex justify-between gap-3 border-t pt-4 text-[17px]', renewal ? 'border-ink/20' : 'border-paper/20')}>
        <span>{fees.size === 1 ? `${amountText([...fees][0])} ILS each` : 'Total paid'}</span>
        <strong>{amountText(total)} ILS</strong>
      </span>
    </button>
  )
}

export default function ClubAdminMoney({ accessToken, clubId, clubName, onOpenEvent }: Props) {
  const [year, setYear] = useState<number>()
  const [view, setView] = useState<'events' | 'memberships'>('events')
  const [fee, setFee] = useState<FeeFilter>('ALL')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<EventStatusFilter>('ALL')
  const { data, loading, error, refresh } = useClubFinances(accessToken, clubId, year)
  const kept = useKept(data)
  const managed = useClubOverviewEvents(accessToken, clubId)

  const reportingYear = data?.reportingPeriod.year ?? year
  const membership = toAmount(data?.income.membership)
  const eventIn = toAmount(data?.events.netRevenue)
  const spent = toAmount(data?.events.expenses)
  const moneyIn = roundAmount(membership + eventIn)
  const left = toAmount(data?.balance.amount)

  const events = data && reportingYear ? eventsInYear(data.events.items, reportingYear) : []
  const search = query.trim().toLowerCase()
  const listed = events.filter(item =>
    (status === 'ALL' || item.status === status) &&
    item.title.toLowerCase().includes(search))
  const registered = new Map(
    managed.events.map(event => [event.id, event.confirmedAttendeeCount]),
  )
  const largest = Math.max(1, ...events.flatMap(item => [
    toAmount(item.netRevenue), toAmount(item.expenses),
  ]))
  const held = events.filter(item =>
    item.status === 'PUBLISHED' &&
    dateYear(item.startsAt) === reportingYear &&
    isPastEvent({ startsAt: item.startsAt, startDate: null })).length

  const payments = data?.history ?? []
  const firstTime = payments.filter(payment => payment.feeType === 'FIRST_TIME')
  const renewals = payments.filter(payment => payment.feeType === 'RENEWAL')
  const sum = (list: ConfirmedMembershipPayment[]) =>
    roundAmount(list.reduce((total, payment) => total + toAmount(payment.amount), 0))

  return (
    <>
      <AdminHead
        eyebrow="Money"
        title="Your club's"
        em="money"
        action={
          <YearSwitch
            year={reportingYear}
            currentYear={data?.reportingPeriod.currentYear}
            loading={loading}
            onYear={setYear}
          />
        }
      />

      {error && (
        <div role="alert" className="mt-6 rounded-3xl border border-rose/30 bg-card p-5">
          <p className="text-sm text-[#6e1630]">{error}</p>
          <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
        </div>
      )}
      {loading && <p role="status" className="mt-4 text-sm text-ink-2">Loading your club's money…</p>}

      <TreasuryStrip
        label="In the treasury now"
        treasury={(data ?? kept)?.treasury}
        currentYear={(data ?? kept)?.reportingPeriod.currentYear}
      />

      <MoneyEquation
        ready={Boolean(data)}
        moneyIn={moneyIn}
        spent={spent}
        left={left}
        inNote="ILS from events and memberships"
        spentNote="ILS on events"
        {...yearResult(data)}
      />

      <div role="group" aria-label="Break it down" className="mt-9 flex flex-wrap items-center gap-2.5">
        <h2 className="mr-auto font-display text-[34px] leading-none">Where it comes from</h2>
        <Choice active={view === 'events'} onClick={() => setView('events')}>Events</Choice>
        <Choice active={view === 'memberships'} onClick={() => setView('memberships')}>Memberships</Choice>
      </div>

      {data && view === 'events' && (
        <>
          <p className="mt-2.5 text-base text-ink-2">
            <strong className="text-ink">{held} {held === 1 ? 'event' : 'events'}</strong>
            {' '}held in {reportingYear}. {amountText(eventIn)} ILS came in after refunds
            and {amountText(spent)} ILS was spent.
          </p>
          {events.length === 0 ? (
            <EmptyScene
              className="mt-4"
              scene="album"
              title="Nothing to count yet"
              text={`No event money in ${reportingYear} yet.`}
            />
          ) : (
            <>
            <MoneyBreakdown title="In detail" totals={data.events} />
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <div role="group" aria-label="Which events" className="mr-auto flex flex-wrap gap-2">
                {STATUSES.map(([value, label]) => (
                  <Choice key={value} active={status === value} onClick={() => setStatus(value)}>{label}</Choice>
                ))}
              </div>
              <input
                type="search"
                value={query}
                placeholder="Search events"
                aria-label="Search events"
                className={cx(adminInput, 'w-full min-w-0 sm:w-[260px]')}
                onChange={event => setQuery(event.target.value)}
              />
            </div>
            {listed.length === 0 && (
              <EmptyScene
                className="mt-4"
                scene="search"
                title="Looked everywhere, found nothing"
                text="No event matches that."
              />
            )}
            <ul className="mt-4 space-y-3">
              {listed.map(item => (
                <li key={item.eventId}>
                  <EventRow
                    item={item}
                    registered={registered.get(item.eventId)}
                    largest={largest}
                    onOpen={() => onOpenEvent(item.eventId, 'money')}
                  />
                </li>
              ))}
            </ul>
            </>
          )}
        </>
      )}

      {data && view === 'memberships' && (
        <>
          <p className="mt-2.5 text-base text-ink-2">
            <strong className="text-ink">
              {payments.length} {payments.length === 1 ? 'membership' : 'memberships'}
            </strong>
            {' '}paid in {reportingYear}, {amountText(membership)} ILS in total.
          </p>
          <div className="mt-4 flex flex-wrap gap-4">
            <MembershipCard renewal={false} payments={firstTime} total={sum(firstTime)}
              active={fee === 'FIRST_TIME'} onSelect={() => setFee('FIRST_TIME')} />
            <MembershipCard renewal payments={renewals} total={sum(renewals)}
              active={fee === 'RENEWAL'} onSelect={() => setFee('RENEWAL')} />
          </div>
          <ClubFinanceHistory
            key={`${clubId}:${data.reportingPeriod.year}`}
            accessToken={accessToken}
            clubId={clubId}
            payments={payments}
            clubName={clubName}
            year={data.reportingPeriod.year}
            fee={fee}
            onFee={setFee}
          />
        </>
      )}
    </>
  )
}
