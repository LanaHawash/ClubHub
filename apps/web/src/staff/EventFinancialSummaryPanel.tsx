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

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'Gross revenue',
                value: data.grossRevenue,
                style: 'bg-mint/60',
              },
              {
                label: 'Completed refunds',
                value: data.completedRefunds,
                style: 'bg-rose-soft/60',
              },
              {
                label: 'Net revenue',
                value: data.netRevenue,
                style: 'bg-lilac/40',
              },
              {
                label: 'Expenses',
                value: data.expenses,
                style: 'bg-butter/40',
              },
            ].map(item => (
              <div
                key={item.label}
                className={`min-w-0 rounded-2xl p-4 ${item.style}`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide">
                  {item.label}
                </p>

                <p className="mt-2 break-words font-display text-3xl">
                  {money(item.value)}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
<div className="min-w-0 rounded-2xl bg-plum p-5 text-white">              <p className="text-sm text-white/80">
                Net contribution
              </p>

              <p className="mt-2 break-words font-display text-3xl xl:text-4xl">
                {money(data.netContribution)}
              </p>

              <p className="mt-2 text-xs text-white/70">
                Revenue minus completed refunds and expenses.
              </p>
            </div>

<div className="min-w-0 rounded-2xl bg-paper p-5">              <p className="text-sm text-ink-2">
                Contribution after refund liabilities
              </p>

              <p className="mt-2 break-words font-display text-3xl xl:text-4xl">
                {money(data.netContributionAfterLiabilities)}
              </p>

              <p className="mt-2 text-xs text-ink-2">
                Net contribution minus outstanding refunds.
              </p>
            </div>
          </div>

          <dl className="mt-5 divide-y divide-ink/10">
            {[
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