import { useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react'

import type {
  ClubFinancesResponse,
} from '../api/clubFinances.types'

import {
  formatFinanceAmount,
  formatFinanceDate,
  formatFinanceDateTime,
} from '../utils/financeFormatting'

import { inputCls } from '../utils/uiStyles'

type Props = {
  data: ClubFinancesResponse
}

const PAGE_SIZE = 10

export default function ClubEventFinanceReport({
  data,
}: Props) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [status, setStatus] = useState<
    'ALL' | 'PUBLISHED' | 'CANCELLED'
  >('ALL')

  const report = data.events
  const balance = data.balance

  const money = (amount: string) =>
    formatFinanceAmount(amount, data.currency)

  const filtered = report.items.filter(item =>
    item.title.toLowerCase().includes(
      search.trim().toLowerCase(),
    ) &&
    (
      status === 'ALL' ||
      item.status === status
    ),
  )

  const pageCount = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE),
  )

  const currentPage = Math.min(page, pageCount)

  const visible = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  return (
    <section className="mt-6 min-w-0 max-w-full rounded-3xl border border-ink/10 bg-card p-4 sm:p-6">
      <h2 className="font-display text-2xl">
        Event budget report
      </h2>

      <p className="mt-2 text-sm text-ink-2">
        Financial activity for {data.reportingPeriod.year}.
        Only events primarily organized by this club
        contribute to its financial totals.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Membership in', amount: balance.membershipIncome, tone: 'bg-lilac/40', Icon: ArrowDownLeft },
          { label: 'Gross event revenue', amount: report.grossRevenue, tone: 'bg-mint/60', Icon: ArrowDownLeft },
          { label: 'Expenses out', amount: report.expenses, tone: 'bg-rose-soft/70', Icon: ArrowUpRight },
        ].map(({ label, amount, tone, Icon }) => (
          <div key={label} className={`min-w-0 rounded-3xl border border-ink/10 p-5 ${tone}`}>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
              <Icon size={14} className="shrink-0" /> {label}
            </p>
            <p className="mt-2 break-words font-display text-5xl leading-none">{money(amount)}</p>
          </div>
        ))}
        <div className="min-w-0 rounded-3xl bg-plum p-5 text-white">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/70">
            <Wallet size={14} className="shrink-0" /> Reporting-year balance
          </p>
          <p className="mt-2 break-words font-display text-5xl leading-none">{money(balance.amount)}</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-ink-2">
        Membership income + gross event revenue − completed event refunds − event expenses.
      </p>

      <dl className="mt-6 grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Gross cash receipts', report.cashRevenue],
          ['Gross online receipts', report.onlineRevenue],
          ['Completed refunds', report.completedRefunds],
          ['Net event revenue', report.netRevenue],
          ['Net event contribution', report.netContribution],
          ['Current outstanding refunds', report.refundDue],
          ['Current pending quotes', report.pendingAmount],
          ['Expired refund amount', report.expiredRefundAmount],
          [
            'Contribution after current liabilities',
            report.netContributionAfterLiabilities,
          ],
        ].map(([label, amount]) => (
          <div key={label} className="flex min-w-0 flex-wrap justify-between gap-2 border-b border-ink/10 py-3">
            <dt className="text-ink-2">{label}</dt>
            <dd className="min-w-0 max-w-full break-words font-mono">{money(amount)}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-4 rounded-xl bg-butter/30 p-3 text-xs text-ink-2">
        Receipts, completed refunds and expenses are reported
        using transaction dates within the selected year.
        Outstanding refunds and pending quotes represent the
        current state, not a historical year-end snapshot.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <input
          className={`${inputCls} min-w-40 flex-1`}
          type="search"
          placeholder="Search events"
          aria-label="Search financial events"
          value={search}
          onChange={e => {
            setSearch(e.target.value)
            setPage(1)
          }}
        />

        <select
          className={inputCls}
          aria-label="Filter event status"
          value={status}
          onChange={e => {
            setStatus(
              e.target.value as typeof status,
            )

            setPage(1)
          }}
        >
          <option value="ALL">All events</option>
          <option value="PUBLISHED">Published</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      <p className="mt-3 text-xs text-ink-2">
        {filtered.length} matching events · {report.eventCount} primary events
      </p>

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-2">
          No matching event financial records.
        </p>
      ) : (
       <div
  className="mt-4 min-w-0 max-w-full overflow-x-auto"
  role="region"
  aria-label="Event financial report table"
  tabIndex={0}
>
          <table className="w-full min-w-[1250px] text-left text-sm">
            <thead className="border-y border-ink/10 text-xs text-ink-2">
              <tr>
                {[
                  'Event',
                  'Status',
                  'Gross revenue',
                  'Cash receipts',
                  'Online receipts',
                  'Refunded',
                  'Refund due',
                  'Pending',
                  'Expenses',
                  'Net contribution',
                  'Expense filing',
                ].map(label => (
                  <th
                    key={label}
                    scope="col"
                    className="p-3 font-semibold"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-ink/10">
              {visible.map(item => (
                <tr key={item.eventId}>
                  <td className="p-3">
                    <p className="font-semibold">
                      {item.title}
                    </p>

                    <p className="mt-1 text-xs text-ink-2">
                      {formatFinanceDate(item.startsAt)}
                    </p>
                  </td>

                  <td className="p-3">
                    {item.status}
                  </td>

                  {[
                    item.grossRevenue,
                    item.cashRevenue,
                    item.onlineRevenue,
                    item.completedRefunds,
                    item.refundDue,
                    item.pendingAmount,
                    item.expenses,
                    item.netContribution,
                  ].map((amount, index) => (
                    <td
                      key={index}
                      className="whitespace-nowrap p-3 font-mono"
                    >
                      {money(amount)}
                    </td>
                  ))}

                  <td className="p-3">
                    {item.expensesFiledAt
                      ? formatFinanceDateTime(
                          item.expensesFiledAt,
                        )
                      : 'Not filed'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

     <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentPage <= 1}
          className="rounded-full border border-ink/20 px-4 py-2 text-sm disabled:opacity-30"
          onClick={() => setPage(currentPage - 1)}
        >
          Previous
        </button>

        <span className="text-sm">
          {currentPage} / {pageCount}
        </span>

        <button
          type="button"
          disabled={currentPage >= pageCount}
          className="rounded-full border border-ink/20 px-4 py-2 text-sm disabled:opacity-30"
          onClick={() => setPage(currentPage + 1)}
        >
          Next
        </button>
      </div>

      <div className="mt-6 min-w-0 rounded-3xl bg-plum p-5 text-white">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/70">
            <Wallet size={14} className="shrink-0" />
            Balance after current event refund liabilities
          </p>

          <p className="mt-2 break-words font-display text-3xl">
            {money(balance.amountAfterEventLiabilities)}
          </p>

          <p className="mt-2 text-xs text-white/70">
            Current liabilities checked at{' '}
            {formatFinanceDateTime(
              data.liabilitiesCheckedAt,
            )}.
          </p>
        </div>
      </div>
    </section>
  )
}
