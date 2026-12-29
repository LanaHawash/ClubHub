import { useCallback, useState } from 'react'
import { Lock } from 'lucide-react'

import { getEventExpenses } from '../api/events'
import type { ManagementEvent } from '../api/events.types'
import type { EventExpenseWindow } from '../api/eventFinances.types'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { useEventFinancialSummary } from '../hooks/useEventFinancialSummary'
import { useKept } from '../hooks/useKept'
import type { WholeRoster } from '../hooks/useWholeRoster'
import { amountText, formatAdminDate, toAmount } from '../utils/clubAdminFormat'
import { momentText } from '../utils/staffRequests'
import { AdminDialog, MoneyEquation, Pill } from './ClubAdminUI'
import { LoadFailed } from './StaffEventUI'

function filingText(window: EventExpenseWindow) {
  switch (window.state) {
    case 'FILED': return `Submitted by the club on ${formatAdminDate(window.filedAt)}.`
    case 'OPEN': return `The club can still change this list until ${momentText(window.closesAt)}.`
    case 'CLOSED': return `This list closed on ${formatAdminDate(window.closesAt)}.`
    default: return 'The club has not submitted this list yet.'
  }
}

/** What people paid, what the club spent, and what is left. */
export default function StaffEventMoney({ accessToken, event, roster, refreshVersion }: {
  accessToken: string
  event: ManagementEvent
  roster: WholeRoster
  refreshVersion: number
}) {
  const [open, setOpen] = useState(false)
  const summary = useEventFinancialSummary(accessToken, event.id, true, refreshVersion)
  const loadExpenses = useCallback(
    (signal: AbortSignal) => getEventExpenses(accessToken, event.id, signal),
    [accessToken, event.id],
  )
  const spending = useEventAdminResource(
    JSON.stringify([accessToken, event.id, refreshVersion, 'staff-expenses']),
    loadExpenses,
  )
  const data = useKept(summary.data)
  const expenses = useKept(spending.data)

  const moneyIn = toAmount(data?.netRevenue)
  const spent = toAmount(data?.expenses)
  const kept = toAmount(data?.netContribution)
  const returned = toAmount(data?.completedRefunds)
  const owed = toAmount(data?.refundDue)
  const paid = roster.data?.items.filter(item => item.paymentStatus === 'PAID').length ?? 0
  const bought = expenses?.items.length ?? 0
  // Only worth saying when another club helped to run the event.
  const shared = data?.informationalOnly && event.collaborators.some(item => item.status === 'ACCEPTED')
  const cancelled = event.status === 'CANCELLED'

  const inNote = [
    'ILS',
    paid > 0
      ? `${paid} ${paid === 1 ? 'person' : 'people'} paid`
      : cancelled ? 'the event was cancelled' : event.isFree ? 'this event is free' : 'nobody has paid yet',
    returned > 0 && `${amountText(returned)} given back`,
  ].filter(Boolean).join(', ')

  return (
    <section id="event-money" tabIndex={-1} aria-label="Event money" className="mt-8 scroll-mt-5 outline-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[34px] leading-none">Event money</h2>
        {bought > 0 && <Pill onClick={() => setOpen(true)}>See what was spent</Pill>}
      </div>
      {summary.error && <LoadFailed message={summary.error} onRetry={summary.refresh} />}
      {spending.error && <LoadFailed message={spending.error} onRetry={spending.refresh} />}
      <MoneyEquation
        ready={data !== null}
        moneyIn={moneyIn}
        spent={spent}
        left={kept}
        inLabel="People paid"
        spentLabel="The club spent"
        inNote={inNote}
        spentNote={bought > 0
          ? `ILS, ${bought} ${bought === 1 ? 'thing' : 'things'} bought`
          : 'ILS, nothing on the list'}
        leftLabel="Kept for the club"
        leftNote="ILS after spending"
      />
      {(owed > 0 || shared) && (
        <p className="mt-3 text-ink-2">
          {owed > 0 && <><strong className="text-ink">{amountText(owed)} ILS</strong> still has to be given back to students. </>}
          {shared && `This money belongs to ${event.club.name}.`}
        </p>
      )}

      <AdminDialog open={open && expenses !== null} title="What the club spent" onClose={() => setOpen(false)}>
        {expenses && (
          <>
            <p className="-mt-3 text-ink-2">{event.title}</p>
            <ul className="gold-scroll mt-4 max-h-[min(320px,45dvh)] overflow-y-auto overscroll-contain pr-3" tabIndex={0} aria-label="What was bought">
              {expenses.items.map(item => (
                <li key={item.id} className="flex items-center justify-between gap-3.5 border-t border-[#e3b42f] py-3.5">
                  <p className="min-w-0">
                    <strong className="block break-words text-[17px]">{item.label}</strong>
                    <span className="text-sm text-ink-2">{formatAdminDate(item.createdAt)}</span>
                  </p>
                  <span className="shrink-0 whitespace-nowrap font-display text-[28px] leading-none">{amountText(item.amount)} ILS</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-rose-soft px-5 py-4 text-[#5e1228]">
              <strong className="text-[17px]">Total spent</strong>
              <span className="font-display text-[38px] leading-none">{amountText(expenses.total)} ILS</span>
            </p>
            <p className="mt-4 flex items-center gap-2 text-sm text-ink-2">
              <Lock size={15} aria-hidden="true" className="shrink-0" /> {filingText(expenses.expenseWindow)}
            </p>
          </>
        )}
      </AdminDialog>
    </section>
  )
}
