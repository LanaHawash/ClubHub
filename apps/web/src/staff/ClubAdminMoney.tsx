import { useState } from 'react'

import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Wallet,
} from 'lucide-react'

import { Btn } from '../components/PaymentUI'

import {
  useClubFinances,
} from '../hooks/useClubFinances'

import ClubFinanceHistory
  from './ClubFinanceHistory'

type Props = {
  accessToken: string
  clubId: string
  clubName: string
  onMembers: () => void
}

/*
 * Original Figma amount formatting.
 *
 * Currency is ILS instead of the prototype's USD.
 * Whole amounts do not require trailing decimals.
 */
function formatMoney(
  amount: string | null | undefined,
  currency = 'ILS',
) {
  if (
    amount === null ||
    amount === undefined
  ) {
    return '—'
  }

  return `${Number(amount).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })} ${currency}`
}

export default function ClubAdminMoney({
  accessToken,
  clubId,
  clubName,
  onMembers,
}: Props) {
  const [year, setYear] =
    useState<number | undefined>()

  const {
    data,
    loading,
    error,
    refresh,
  } = useClubFinances(
    accessToken,
    clubId,
    year,
  )

  const reportingYear =
    data?.reportingPeriod.year ?? year

  const currentYear =
    data?.reportingPeriod.currentYear

  const currency =
    data?.currency ?? 'ILS'

  const income = data?.income

  const pending = data?.current.pendingCash

  const future = data?.future

  function money(
    amount: string | null | undefined,
  ) {
    return formatMoney(
      amount,
      currency,
    )
  }

  return (
    <>

      {/* Original Figma PageHead */}

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">

        <div>

          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-rose">
            Finance
          </p>

          <h1 className="font-display text-5xl leading-none sm:text-6xl">
            Money
          </h1>

          <p className="mt-3 max-w-xl text-ink-2">
            Membership fees and event income are kept apart.
            Only confirmed payments count toward your budget.
          </p>

        </div>

        {/* Required annual reporting control */}

        <div>

          <p className="mb-2 text-center font-mono text-[10px] uppercase tracking-wider text-ink-2">
            Reporting year
          </p>

          <div className="flex items-center gap-2 rounded-full border border-ink/20 bg-card p-1">

            <button
              type="button"
              aria-label="Previous reporting year"
              disabled={
                loading ||
                !reportingYear ||
                reportingYear <= 2000
              }
              className="grid size-8 place-items-center rounded-full transition hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-30"
              onClick={() => {
                if (reportingYear) {
                  setYear(reportingYear - 1)
                }
              }}
            >
              <ChevronLeft size={17} />
            </button>

            <span className="min-w-14 text-center font-display text-xl">
              {reportingYear ?? '—'}
            </span>

            <button
              type="button"
              aria-label="Next reporting year"
              disabled={
                loading ||
                !reportingYear ||
                !currentYear ||
                reportingYear >= currentYear
              }
              className="grid size-8 place-items-center rounded-full transition hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-30"
              onClick={() => {
                if (reportingYear) {
                  setYear(reportingYear + 1)
                }
              }}
            >
              <ChevronRight size={17} />
            </button>

          </div>

        </div>

      </div>

      {error && (
        <div className="mb-6 rounded-3xl border border-rose/30 bg-card p-5">

          <p
            role="alert"
            className="text-sm text-rose"
          >
            {error}
          </p>

          <Btn
            type="button"
            size="sm"
            v="ghost"
            className="mt-3"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {/* Original Figma financial cards */}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

        <div className="min-w-0 rounded-3xl border border-ink/10 bg-lilac/40 p-5">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">

            <ArrowDownLeft size={14} />

            Membership in

          </p>

          <p className="mt-2 break-words font-display text-5xl leading-none">
            {money(income?.membership)}
          </p>

        </div>

        <div className="min-w-0 rounded-3xl border border-ink/10 bg-mint/60 p-5">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">

            <ArrowDownLeft size={14} />

            Events in

          </p>

          <p className="mt-2 font-display text-5xl leading-none">
            {money(future?.eventIncome)}
          </p>

        </div>

        <div className="min-w-0 rounded-3xl border border-ink/10 bg-rose-soft/70 p-5">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">

            <ArrowUpRight size={14} />

            Expenses out

          </p>

          <p className="mt-2 font-display text-5xl leading-none">
            {money(future?.expenses)}
          </p>

        </div>

        <div className="min-w-0 rounded-3xl bg-plum p-5 text-white">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/70">

            <Wallet size={14} />

            Budget remaining

          </p>

          <p className="mt-2 font-display text-5xl leading-none">
            {money(future?.budgetRemaining)}
          </p>

        </div>

      </div>

      {/* Original budget formula */}

      <p className="mt-3 text-sm text-ink-2">
        Budget = membership in + events in − expenses out.
      </p>

      {loading && (
        <p
          role="status"
          className="mt-3 text-sm text-ink-2"
        >
          Loading financial information...
        </p>
      )}

      {/* Original compact pending payments panel */}

      <section className="mt-6 rounded-3xl border border-dashed border-ink/10 bg-butter/30 p-5 sm:p-6">

        <div className="flex flex-wrap items-center justify-between gap-3">

          <div>

            <p className="flex items-center gap-2 font-semibold">

              <Clock size={16} />

              Pending, not counted yet

            </p>

            <p className="text-sm text-ink-2">
              Current in-person payments awaiting confirmation.
            </p>

          </div>

          <p className="font-display text-4xl leading-none">
            {money(pending?.amount)}
          </p>

        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-sm">

          <span className="inline-flex rounded-full bg-card px-3 py-1 text-xs font-semibold">

            Membership {money(pending?.amount)}

            {pending && (
              <>
                {' · '}
                {pending.count}
                {' '}
                {pending.count === 1
                  ? 'payment'
                  : 'payments'}
              </>
            )}

          </span>

          <span className="inline-flex rounded-full bg-card px-3 py-1 text-xs font-semibold">

            Events {money(null)}

          </span>

          {pending &&
            pending.boardNomination.count > 0 && (
              <span className="inline-flex rounded-full bg-card px-3 py-1 text-xs font-semibold">

                Deanship{' '}

                {money(
                  pending.boardNomination.amount,
                )}

              </span>
            )}

        </div>

      </section>

      {/* Original Figma membership income panel */}

      <section className="mt-6 rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

        <div className="mb-4 flex items-center justify-between gap-3">

          <h2 className="font-display text-2xl leading-none">
            Membership income
          </h2>

          <Btn
            type="button"
            size="sm"
            v="ghost"
            onClick={onMembers}
          >
            Applications
          </Btn>

        </div>

        <dl className="grid gap-3 text-sm sm:grid-cols-3">

          <div className="rounded-2xl bg-paper p-4">

            <dt className="text-ink-2">
              Active members
            </dt>

            <dd className="mt-1 font-display text-3xl">
              {data?.current.activeMembers ?? '—'}
            </dd>

          </div>

          <div className="rounded-2xl bg-paper p-4">

            <dt className="text-ink-2">
              Collected this period
            </dt>

            <dd className="mt-1 font-display text-3xl">
              {money(income?.membership)}
            </dd>

          </div>

          <div className="rounded-2xl bg-paper p-4">

            <dt className="text-ink-2">
              Confirmed today
            </dt>

            <dd className="mt-1 font-display text-3xl">

              {reportingYear === currentYear
                ? money(
                    income?.confirmedToday.amount,
                  )
                : '—'}

            </dd>

          </div>

        </dl>

        {pending &&
          pending.ordinary.count > 0 && (
            <p className="mt-4 text-sm text-ink-2">

              {pending.ordinary.count}
              {' '}

              {pending.ordinary.count === 1
                ? 'application'
                : 'applications'}

              {' '}waiting on payments totaling{' '}

              {money(pending.ordinary.amount)}.

            </p>
          )}

        {pending &&
          pending.boardNomination.count > 0 && (
            <p className="mt-2 text-sm text-ink-2">

              {pending.boardNomination.count}
              {' '}board nomination payments awaiting
              Deanship confirmation.

            </p>
          )}

        {/* Additional financial information,
            collapsed to preserve Figma proportions. */}

        {income && (
          <details className="mt-4 border-t border-ink/10 pt-3">

            <summary className="cursor-pointer text-sm font-semibold text-ink-2">

              Income breakdown

            </summary>

            <div className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">

              {[
                [
                  'First-time memberships',
                  income.firstTime,
                ],
                [
                  'Renewals',
                  income.renewal,
                ],
                [
                  'Cash',
                  income.cash,
                ],
                [
                  'Online',
                  income.online,
                ],
                [
                  'Ordinary memberships',
                  income.ordinary,
                ],
                [
                  'Board nominations',
                  income.boardNomination,
                ],
                [
                  'Confirmed by club administrators',
                  income.cashByAuthority.clubAdministrator,
                ],
                [
                  'Confirmed by Deanship',
                  income.cashByAuthority.deanship,
                ],
                [
                  'Other cash confirmation authority',
                  income.cashByAuthority.other,
                ],
              ].map(([label, amount]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3 border-b border-ink/10 pb-2"
                >

                  <span className="text-ink-2">
                    {label}
                  </span>

                  <span className="shrink-0 font-semibold">
                    {money(amount)}
                  </span>

                </div>
              ))}

            </div>

            <p className="mt-4 text-xs text-ink-2">
              These categories describe the same income
              and must not be added together.
              Confirmation authority does not establish
              physical cash custody.
            </p>

          </details>
        )}

        {(data?.current.refundRequiredCount ?? 0) > 0 && (
          <p className="mt-4 rounded-xl bg-rose-soft/60 px-3 py-2 text-sm">

            {data?.current.refundRequiredCount}

            {' '}payments require refund review and
            are excluded from confirmed income.

          </p>
        )}

      </section>

      {/* Sprint 6 confirmed payment history */}

      {data && !error && (
        <ClubFinanceHistory
          key={`${clubId}:${data.reportingPeriod.year}`}
          payments={data.history}
          clubName={clubName}
          year={data.reportingPeriod.year}
        />
      )}

      {/* Original Figma event budget report */}

      <section className="mt-6 rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

        <h2 className="mb-4 font-display text-2xl leading-none">
          Event budget report
        </h2>

        <p className="text-ink-2">
          Event financial reporting will be available
          when event management is implemented.
        </p>

        {/* Original dark plum budget footer */}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-plum p-5 text-white">

          <p className="text-sm text-white/80">

            Membership {money(income?.membership)}

            {' + events '}

            {money(future?.eventIncome)}

            {' − expenses '}

            {money(future?.expenses)}

          </p>

          <p className="font-display text-4xl leading-none">

            {money(future?.budgetRemaining)}

            {' '}

            <span className="text-base text-white/60">
              remaining
            </span>

          </p>

        </div>

      </section>

    </>
  )
}