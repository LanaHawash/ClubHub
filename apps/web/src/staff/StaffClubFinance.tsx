import { useState } from 'react'

import type { ClubFinancesResponse } from '../api/clubFinances.types'
import EmptyScene from '../components/EmptyScene'
import { useClubFinances } from '../hooks/useClubFinances'
import { useKept } from '../hooks/useKept'
import { useMemberPhotos } from '../hooks/useMemberPhotos'
import { useStaffClubEvents } from '../hooks/useStaffClubEvents'
import {
  adminInput,
  amountText,
  eventsInYear,
  formatAdminDate,
  roundAmount,
  toAmount,
  yearResult,
} from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { EventRow, YearSwitch } from './ClubAdminMoney'
import { Choice, MoneyEquation } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import { LoadFailed, PersonCell, ScrollTable } from './StaffEventUI'
import TreasuryStrip from './TreasuryStrip'

type Shared = { accessToken: string; clubId: string; data: ClubFinancesResponse }

function EventMoney({ accessToken, clubId, data, onOpenEvent }: Shared & {
  onOpenEvent: (eventId: string) => void
}) {
  const [query, setQuery] = useState('')
  const { events: managed } = useStaffClubEvents(accessToken, clubId)
  const registered = new Map(managed?.map(event => [event.id, event.confirmedAttendeeCount]))
  const { year } = data.reportingPeriod
  const events = eventsInYear(data.events.items, year)
  const search = query.trim().toLowerCase()
  const listed = events.filter(item => item.title.toLowerCase().includes(search))
  const largest = Math.max(1, ...events.flatMap(item => [
    toAmount(item.netRevenue), toAmount(item.expenses),
  ]))

  if (events.length === 0) {
    return (
      <EmptyScene
        className="mt-4"
        scene="album"
        title="Nothing to count yet"
        text={`No event money in ${year} yet.`}
      />
    )
  }
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-base text-ink-2">
          <strong className="text-ink">{amountText(data.events.netRevenue)} ILS</strong>
          {' '}came in from events and {amountText(data.events.expenses)} ILS was spent on them.
        </p>
        <input
          type="search"
          value={query}
          placeholder="Search events"
          aria-label="Search events"
          className={cx(adminInput, 'w-full min-w-0 sm:w-[230px]')}
          onChange={event => setQuery(event.target.value)}
        />
      </div>
      {listed.length === 0 && <p className="py-6 text-center text-ink-2">No event matches that.</p>}
      <ul className="mt-3.5 space-y-3">
        {listed.map(item => (
          <li key={item.eventId}>
            <EventRow
              item={item}
              registered={registered.get(item.eventId)}
              largest={largest}
              onOpen={() => onOpenEvent(item.eventId)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

const FEES = [
  ['ALL', 'Everyone'],
  ['FIRST_TIME', 'First time'],
  ['RENEWAL', 'Renewals'],
] as const

function MembershipMoney({ accessToken, clubId, data }: Shared) {
  const photoOf = useMemberPhotos(accessToken, clubId)
  const [fee, setFee] = useState<(typeof FEES)[number][0]>('ALL')
  const [query, setQuery] = useState('')
  const payments = data.history
  const { year } = data.reportingPeriod
  const of = (type: string) =>
    type === 'ALL' ? payments : payments.filter(payment => payment.feeType === type)
  const search = query.trim().toLowerCase()
  const listed = of(fee).filter(payment =>
    `${payment.student.fullName} ${payment.student.universityId}`.toLowerCase().includes(search))
  const first = of('FIRST_TIME').length
  const renewed = of('RENEWAL').length

  return (
    <>
      <p className="mt-3 text-base text-ink-2">
        <strong className="text-ink">{amountText(data.income.membership)} ILS</strong>
        {' '}came in from {payments.length} {payments.length === 1 ? 'membership' : 'memberships'}.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <div className="min-w-0 flex-[1_1_200px] rounded-[20px] bg-lilac px-5 py-4 text-plum">
          <p className="font-display text-[44px] leading-none">{amountText(data.income.firstTime)}</p>
          <p className="mt-1.5 text-sm">ILS from {first} first-time {first === 1 ? 'member' : 'members'}</p>
        </div>
        <div className="min-w-0 flex-[1_1_200px] rounded-[20px] bg-butter px-5 py-4 text-ink">
          <p className="font-display text-[44px] leading-none">{amountText(data.income.renewal)}</p>
          <p className="mt-1.5 text-sm">ILS from {renewed} {renewed === 1 ? 'renewal' : 'renewals'}</p>
        </div>
      </div>
      <section aria-label="Who paid" className="mt-4 rounded-[26px] border border-ink/10 bg-card px-5 pb-5 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Which memberships" className="flex flex-wrap gap-2">
            {FEES.map(([value, label]) => (
              <Choice key={value} active={fee === value} onClick={() => setFee(value)}>
                {label} · {of(value).length}
              </Choice>
            ))}
          </div>
          <input
            type="search"
            value={query}
            placeholder="Search name or ID"
            aria-label="Search payments"
            className={cx(adminInput, 'w-full min-w-0 sm:w-[230px]')}
            onChange={event => setQuery(event.target.value)}
          />
        </div>
        <ScrollTable
          label="Membership payments"
          minWidth={660}
          className="max-h-[520px]"
          empty={listed.length === 0 && (payments.length === 0
            ? `Nobody has paid for a membership in ${year} yet.`
            : 'Nobody matches that search.')}
          columns={[
            { label: 'Student', width: '34%' },
            { label: 'Membership', width: '18%' },
            { label: 'Paid with', width: '16%' },
            { label: 'Date', width: '18%' },
            { label: 'Amount', width: '14%', right: true },
          ]}
        >
          {listed.map(payment => (
            <tr key={payment.paymentId}>
              <td>
                <PersonCell
                  name={payment.student.fullName}
                  universityId={payment.student.universityId}
                  photoUrl={photoOf(payment.student.universityId)}
                />
              </td>
              <td>
                <Chip className={payment.feeType === 'RENEWAL' ? 'bg-butter text-ink' : 'bg-lilac text-plum'}>
                  {payment.feeType === 'RENEWAL' ? 'Renewal' : 'First time'}
                </Chip>
              </td>
              <td>{payment.method === 'ONLINE' ? 'Online' : 'Cash'}</td>
              <td className="whitespace-nowrap text-ink-2">{formatAdminDate(payment.confirmedAt)}</td>
              <td className="whitespace-nowrap text-right font-bold">{amountText(payment.amount)} ILS</td>
            </tr>
          ))}
        </ScrollTable>
      </section>
    </>
  )
}

/** One club's money as its admins see it, to look at only. */
export default function StaffClubFinance({ accessToken, clubId, onOpenEvent }: {
  accessToken: string
  clubId: string
  onOpenEvent: (eventId: string) => void
}) {
  const [year, setYear] = useState<number>()
  const [view, setView] = useState<'events' | 'memberships'>('events')
  const { data: latest, loading, error, refresh } = useClubFinances(accessToken, clubId, year)
  const kept = useKept(latest)
  // Never show one year's money under another year.
  const data = latest ?? (kept && year === kept.reportingPeriod.year ? kept : null)
  const spent = toAmount(data?.events.expenses)

  return (
    <section aria-label="Club finance">
      <div className="flex flex-wrap items-center justify-between gap-3.5">
        <h2 className="font-display text-[40px] leading-none">The club's <em className="text-rose">money</em></h2>
        <YearSwitch
          year={data?.reportingPeriod.year ?? year}
          currentYear={data?.reportingPeriod.currentYear}
          loading={loading}
          onYear={setYear}
        />
      </div>
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {loading && !data && <p role="status" className="mt-4 text-ink-2">Loading the club's money…</p>}
      <TreasuryStrip
        label="In the club's treasury now"
        treasury={(data ?? kept)?.treasury}
        currentYear={(data ?? kept)?.reportingPeriod.currentYear}
      />
      <MoneyEquation
        ready={Boolean(data)}
        moneyIn={roundAmount(toAmount(data?.income.membership) + toAmount(data?.events.netRevenue))}
        spent={spent}
        left={toAmount(data?.balance.amount)}
        inNote="ILS from events and memberships"
        spentNote="ILS on events"
        {...yearResult(data)}
      />
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3.5">
        <h2 className="font-display text-[34px] leading-none">Where it comes from</h2>
        <div role="group" aria-label="Which money" className="flex flex-wrap gap-2">
          <Choice active={view === 'events'} onClick={() => setView('events')}>Events</Choice>
          <Choice active={view === 'memberships'} onClick={() => setView('memberships')}>Memberships</Choice>
        </div>
      </div>
      {data && (view === 'events'
        ? <EventMoney accessToken={accessToken} clubId={clubId} data={data} onOpenEvent={onOpenEvent} />
        : <MembershipMoney accessToken={accessToken} clubId={clubId} data={data} />)}
    </section>
  )
}
