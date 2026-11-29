import type { ReactNode } from 'react'

import {
  CalendarPlus,
  ChevronRight,
  Clock,
  DollarSign,
  Ticket,
} from 'lucide-react'

import { Btn } from '../components/PaymentUI'

import { useClubFinances } from '../hooks/useClubFinances'

import {
  formatFinanceAmount,
} from '../utils/financeFormatting'

type Props = {
  accessToken: string
  clubId: string
  clubName: string

  onMembers: () => void
  onPayments: () => void
  onEvents: () => void
  onMessages: () => void
}

/*
 * Original Figma-style statistics card.
 */
function Stat({
  label,
  value,
  hint,
  tone = 'bg-card',
}: {
  label: string
  value: string | number
  hint: string
  tone?: string
}) {
  return (
    <div
      className={`rounded-3xl border border-ink/10 p-5 ${tone}`}
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-2">
        {label}
      </p>

      <p className="mt-2 font-display text-4xl leading-none">
        {value}
      </p>

      <p className="mt-2 text-sm text-ink-2">
        {hint}
      </p>
    </div>
  )
}

/*
 * Preserve the original Panel layout.
 *
 * In particular, the upcoming events panel must be
 * a direct child of the main grid so it stretches
 * to match the right column.
 */
function Panel({
  title,
  action,
  children,
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="min-w-0 rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">

          <h2 className="font-display text-2xl leading-none">
            {title}
          </h2>

          {action}

        </div>
      )}

      {children}

    </section>
  )
}

/*
 * Restore the original Figma empty-state proportions.
 */
function Empty({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-3xl border-2 border-dashed border-ink/20 px-6 py-10 text-center">

      <h3 className="font-display text-3xl">
        {title}
      </h3>

      <p className="mx-auto mt-2 max-w-sm text-ink-2">
        {body}
      </p>

      {action && (
        <div className="mt-5">
          {action}
        </div>
      )}

    </div>
  )
}

export default function ClubAdminOverview({
  accessToken,
  clubId,
  clubName,

  onMembers,
  onPayments,
  onEvents,
  onMessages,
}: Props) {
  const {
    data,
    loading,
    error,
    refresh,
  } = useClubFinances(
    accessToken,
    clubId,
  )

  const current = data?.current

  const ordinaryCash =
    current?.pendingCash.ordinary

  const boardCash =
    current?.pendingCash.boardNomination

  const pendingApplications =
    current?.pendingApplicationCount ?? 0

  const refundRequiredCount =
    current?.refundRequiredCount ?? 0

  function money(
    amount: string | null | undefined,
  ) {
    return formatFinanceAmount(
      amount,
      data?.currency ?? 'ILS',
    )
  }

  const hasAttention =
    pendingApplications > 0 ||
    (ordinaryCash?.count ?? 0) > 0 ||
    (boardCash?.count ?? 0) > 0 ||
    refundRequiredCount > 0

  return (
    <>

      {/* Original Figma page heading */}

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">

        <div>

          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-rose">
            Overview
          </p>

          <h1 className="font-display text-5xl leading-none sm:text-6xl">

            Welcome back,{' '}

            <em className="text-rose">
              {clubName.split(' ')[0]}
            </em>.

          </h1>

          <p className="mt-3 max-w-xl text-ink-2">
            Here is what is happening across your
            club right now.
          </p>

        </div>

        <Btn
          type="button"
          disabled
          title="Available when event management is implemented"
        >
          <CalendarPlus size={17} />
          New event
        </Btn>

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
            className="mt-3"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {/* Original four-stat arrangement */}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

        <Stat
          label="Upcoming events"
          value="—"
          hint="Coming later"
        />

        <Stat
          label="Registrations"
          value="—"
          hint="Coming later"
          tone="bg-lilac/40"
        />

        <Stat
          label="Money collected"
          value={money(data?.income.membership)}
          hint="From confirmed memberships"
          tone="bg-mint/60"
        />

        <Stat
          label="Awaiting payment"
          value={money(current?.pendingCash.amount)}
          hint={
            current
              ? `${current.pendingCash.count} in-person payments`
              : 'Pending cash payments'
          }
          tone="bg-butter/60"
        />

      </div>

      {/* Original Figma grid structure */}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">

        {/* Direct grid child — no additional wrapper */}

        <Panel
          title="Upcoming events"

          action={
            <Btn
              type="button"
              size="sm"
              v="ghost"
              onClick={onEvents}
            >
              All events
            </Btn>
          }
        >

          <Empty
            title="Nothing scheduled"

            body="Post your first event and students will see it right away once it is approved."

            action={
              <Btn
                type="button"
                disabled
                title="Available in a future sprint"
              >
                Create event
              </Btn>
            }
          />

        </Panel>

        {/* Original right column */}

        <div className="space-y-6">

          <Panel
            title="Messages"

            action={
              <Btn
                type="button"
                size="sm"
                v="ghost"
                onClick={onMessages}
              >
                Inbox
              </Btn>
            }
          >

            <div className="rounded-xl bg-paper px-3 py-2.5 text-sm">

              <span className="block font-semibold">
                Club inbox
              </span>

              <span className="block text-ink-2">
                Messages coming in a future sprint.
              </span>

            </div>

          </Panel>

          {/* Original attention-row styling */}

          <Panel title="Needs your attention">

            <ul className="space-y-2 text-sm">

              {loading && (
                <li className="text-ink-2">
                  Loading membership information...
                </li>
              )}

              {error && (
                <li className="text-ink-2">
                  Membership information unavailable.
                </li>
              )}

              {data && !error && (
                <>

                  {pendingApplications > 0 && (
                    <li>

                      <button
                        type="button"
                        onClick={onMembers}
                        className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left font-semibold hover:ring-2 hover:ring-rose"
                      >

                        <span>
                          {pendingApplications} membership{' '}

                          {pendingApplications === 1
                            ? 'application'
                            : 'applications'}
                        </span>

                        <ChevronRight
                          size={16}
                          className="shrink-0"
                        />

                      </button>

                    </li>
                  )}

                  {ordinaryCash &&
                    ordinaryCash.count > 0 && (
                      <li>

                        <button
                          type="button"
                          onClick={onPayments}
                          className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
                        >

                          <span className="min-w-0">

                            <span className="block font-semibold">
                              {ordinaryCash.count} cash{' '}

                              {ordinaryCash.count === 1
                                ? 'payment'
                                : 'payments'}
                            </span>

                            <span className="block text-xs text-ink-2">
                              {money(ordinaryCash.amount)}
                              {' '}awaiting confirmation
                            </span>

                          </span>

                          <span className="shrink-0 rounded-full bg-butter px-3 py-1 text-xs font-semibold">
                            Confirm
                          </span>

                        </button>

                      </li>
                    )}

                  {boardCash &&
                    boardCash.count > 0 && (
                      <li>

                        <button
                          type="button"
                          onClick={onPayments}
                          className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
                        >

                          <span className="min-w-0">

                            <span className="block font-semibold">
                              Board nominations
                            </span>

                            <span className="block text-xs text-ink-2">
                              {money(boardCash.amount)}
                              {' '}awaiting payment
                            </span>

                          </span>

                          <span className="shrink-0 rounded-full bg-butter px-3 py-1 text-xs font-semibold">
                            Deanship
                          </span>

                        </button>

                      </li>
                    )}

                  {refundRequiredCount > 0 && (
                    <li>

                      <button
                        type="button"
                        onClick={onPayments}
                        className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
                      >

                        <span className="font-semibold">

                          {refundRequiredCount} refund{' '}

                          {refundRequiredCount === 1
                            ? 'review'
                            : 'reviews'}

                        </span>

                        <span className="shrink-0 rounded-full bg-rose-soft px-3 py-1 text-xs font-semibold">
                          Review
                        </span>

                      </button>

                    </li>
                  )}

                  {!hasAttention && (
                    <li className="text-ink-2">
                      You are all caught up.
                    </li>
                  )}

                </>
              )}

            </ul>

          </Panel>

          {/* Compact Figma membership summary */}

          <Panel>

            <div className="grid grid-cols-2 items-center gap-3">

              {/* Keep icon and text grouped together */}

              <div className="flex min-w-0 items-center gap-3">

                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-rose-soft">

                  <Ticket size={22} />

                </span>

                <div className="min-w-0">

                  <p className="font-display text-3xl leading-none">
                    {current?.activeMembers ?? '—'}
                  </p>

                  <p className="mt-1 text-sm text-ink-2">
                    active members
                  </p>

                </div>

              </div>

              {/* Keep financial icon and amount grouped */}

              <div className="flex min-w-0 items-center gap-3">

                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-mint/60">

                  <DollarSign size={22} />

                </span>

                <div className="min-w-0">

                  <p className="break-words font-display text-2xl leading-none">

                    {money(data?.income.membership)}

                  </p>

                  <p className="mt-1 text-sm text-ink-2">
                    membership income
                  </p>

                </div>

              </div>

            </div>

            <p className="mt-4 flex items-center gap-2 text-xs text-ink-2">

              <Clock size={13} />

              {data
                ? `Calendar year ${data.reportingPeriod.year}`
                : 'Current reporting year'}

            </p>

          </Panel>

        </div>

      </div>

    </>
  )
}