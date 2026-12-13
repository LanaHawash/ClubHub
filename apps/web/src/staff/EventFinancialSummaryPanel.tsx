import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react'
import {
  useEventFinancialSummary,
} from '../hooks/useEventFinancialSummary'

import {
  formatFinanceAmount,
  formatFinanceDateTime,
} from '../utils/financeFormatting'

import {
  Btn,
  Panel,
} from './EventAdminUI'

type FinancialResource =
  ReturnType<typeof useEventFinancialSummary>

type Props = {
  accessToken: string
  eventId: string
  refreshVersion?: number
  resource?: FinancialResource
}

export default function EventFinancialSummaryPanel({
  accessToken,
  eventId,
  refreshVersion = 0,
  resource,
}: Props) {
  const ownResource = useEventFinancialSummary(
    accessToken,
    eventId,
    !resource,
    refreshVersion,
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = resource ?? ownResource

  const money = (amount: string) =>
    formatFinanceAmount(
      amount,
      data?.currency ?? 'ILS',
    )

  return (
    <Panel
      className="mt-6"
      title="Event finances"
      action={
        <Btn
          v="ghost"
          size="sm"
          onClick={refresh}
          disabled={loading}
        >
          Refresh
        </Btn>
      }
    >
      {loading && (
        <p role="status" className="text-sm text-ink-2">
          Loading financial information...
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-rose">
          {error}
        </p>
      )}

      {data && !error && (
        <>
          <p className="mb-4 text-sm text-ink-2">
            {data.informationalOnly
              ? 'Read-only overview. Financial ownership belongs to the primary organizing club.'
              : 'Confirmed event transactions and current outstanding financial obligations.'}
          </p>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Gross revenue', value: data.grossRevenue, tone: 'bg-lilac/40', Icon: ArrowDownLeft },
              { label: 'Net revenue', value: data.netRevenue, tone: 'bg-mint/60', Icon: ArrowDownLeft },
              { label: 'Expenses', value: data.expenses, tone: 'bg-rose-soft/70', Icon: ArrowUpRight },
            ].map(({ label, value, tone, Icon }) => (
              <div key={label} className={`min-w-0 rounded-3xl border border-ink/10 p-5 ${tone}`}>
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
                  <Icon size={14} className="shrink-0" /> {label}
                </p>
                <p className="mt-2 break-words font-display text-5xl leading-none">{money(value)}</p>
              </div>
            ))}
            <div className="min-w-0 rounded-3xl bg-plum p-5 text-white">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/70">
                <Wallet size={14} className="shrink-0" /> Net contribution
              </p>
              <p className="mt-2 break-words font-display text-5xl leading-none">{money(data.netContribution)}</p>
            </div>
          </div>
          <p className="mt-3 text-sm text-ink-2">
            Net contribution = gross revenue − completed refunds − expenses.
          </p>
          <div className="mt-6 min-w-0 rounded-3xl border border-dashed border-ink/10 bg-butter/30 p-5">
            <p className="text-sm text-ink-2">Contribution after refund liabilities</p>
            <p className="mt-2 break-words font-display text-3xl leading-none">
              {money(data.netContributionAfterLiabilities)}
            </p>
            <p className="mt-2 text-xs text-ink-2">Net contribution minus outstanding refunds.</p>
          </div>

          <dl className="mt-5 divide-y divide-ink/10">
            {[
              ['Completed refunds', data.completedRefunds],
              ['Gross cash receipts', data.cashRevenue],
              ['Gross online receipts', data.onlineRevenue],
              ['Outstanding refunds', data.refundDue],
              ['Expired refund amount', data.expiredRefundAmount],
              ['Pending registration quotes', data.pendingAmount],
              ['Net revenue after liabilities', data.netRevenueAfterLiabilities],
            ].map(([label, amount]) => (
              <div
                key={label}
                className="flex flex-wrap justify-between gap-3 py-3 text-sm"
              >
                <dt className="text-ink-2">{label}</dt>

               <dd className="min-w-0 max-w-full break-words font-semibold">
  {money(amount)}
</dd>
              </div>
            ))}
          </dl>

          <p className="mt-3 rounded-xl bg-butter/30 p-3 text-xs text-ink-2">
            Pending registration quotes are not collected revenue
            and are not necessarily immediately collectible.
            Outstanding refunds represent current liabilities.
          </p>

          <p className="mt-3 text-xs text-ink-2">
            Last checked: {formatFinanceDateTime(data.checkedAt)}
          </p>
        </>
      )}
    </Panel>
  )
}
