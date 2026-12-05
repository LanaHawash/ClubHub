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
  useClubOverviewEvents,
} from '../hooks/useClubOverviewEvents'

import {
  formatEventDate,
  formatEventTime,
} from '../utils/eventDates'

import {
  StatusChip,
} from './EventAdminUI'


import {
  formatFinanceAmount,
} from '../utils/financeFormatting'

type Props = {
  accessToken: string
  clubId: string
  clubName: string

  onMembers: () => void

  onEvents: () => void
  onCreateEvent: () => void
onOpenEvent: (eventId: string) => void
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

  onEvents,
  onMessages,
  onCreateEvent,
  onOpenEvent,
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
const eventData = useClubOverviewEvents(
  accessToken,
  clubId,
)
  const current = data?.current

  const pendingApplications =
    current?.pendingApplicationCount ?? 0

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
  eventData.awaitingApproval.length > 0 ||
  eventData.needsChanges.length > 0 ||
  eventData.awaitingCollaborators.length > 0 ||
  eventData.pendingInvitations.length > 0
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
  onClick={onCreateEvent}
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
  value={
    eventData.loading || eventData.error
      ? '—'
      : eventData.upcoming.length
  }
  hint={
    eventData.loading
      ? 'Loading events…'
      : eventData.error
        ? 'Event information unavailable'
        : `${eventData.awaitingApproval.length} awaiting approval`
  }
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

{eventData.loading ? (
  <p
    role="status"
    className="text-sm text-ink-2"
  >
    Loading events…
  </p>
) : eventData.error ? (
  <Empty
    title="Unable to load events"
    body={eventData.error}
    action={
      <Btn
        size="sm"
        onClick={eventData.refresh}
      >
        Retry
      </Btn>
    }
  />
) : eventData.upcoming.length === 0 ? (
  <Empty
    title="Nothing scheduled"
    body="Post your first event and students will see it once it is approved."
    action={
      <Btn
        type="button"
        onClick={onCreateEvent}
      >
        Create event
      </Btn>
    }
  />
) : (
  <div className="space-y-3">
    {eventData.upcoming.slice(0, 4).map(event => (
      <button
        key={event.id}
        type="button"
        onClick={() => onOpenEvent(event.id)}
        className="flex w-full items-center gap-3 rounded-2xl bg-paper p-3 text-left transition hover:ring-2 hover:ring-rose"
      >
        {event.imageUrl ? (
          <img
            src={event.imageUrl}
            alt=""
            className="size-16 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-lilac/40">
            <CalendarPlus size={22} />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {event.title}
          </p>

          <p className="mt-1 text-xs text-ink-2">
            {formatEventDate(event)}
            {' · '}
            {formatEventTime(event)}
          </p>

          <p className="mt-1 truncate text-xs text-ink-2">
            {event.location || 'Location TBA'}
          </p>
        </div>

        <ChevronRight
          size={16}
          className="shrink-0"
        />
      </button>
    ))}
  </div>
)}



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
                {eventData.loading
  ? 'Loading collaboration invitations…'
  : eventData.error
    ? 'Invitation information unavailable.'
    : eventData.pendingInvitations.length > 0
      ? `${eventData.pendingInvitations.length} collaboration invitation${eventData.pendingInvitations.length === 1 ? '' : 's'} awaiting your response.`
      : 'No collaboration invitations awaiting response.'}
              </span>

            </div>

          </Panel>

          {/* Original attention-row styling */}

          <Panel title="Needs your attention">

            <ul className="space-y-2 text-sm">
{eventData.loading && (
  <li className="text-ink-2">
    Loading event information…
  </li>
)}

{eventData.error && (
  <li className="text-ink-2">
    Event information unavailable.
  </li>
)}

{!eventData.loading && !eventData.error && (
  <>
  {eventData.awaitingApproval.map(event => (
  <li key={`approval:${event.id}`}>
    <button
      type="button"
      onClick={() => onOpenEvent(event.id)}
      className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
    >
      <span
        className="min-w-0 flex-1 truncate font-semibold"
        title={event.title}
      >
        {event.title}
      </span>

      <StatusChip status={event.status} />
    </button>
  </li>
))}
    {eventData.needsChanges.map(event => (
      <li key={`rejected:${event.id}`}>
        <button
          type="button"
          onClick={() => onOpenEvent(event.id)}
          className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
        >
          <span className="min-w-0">
            <span className="block font-semibold">
              {event.title}
            </span>

            <span className="block text-xs text-ink-2">
              Event needs changes
            </span>
          </span>

          <span className="shrink-0 rounded-full bg-rose-soft px-3 py-1 text-xs font-semibold">
            Review
          </span>
        </button>
      </li>
    ))}

    {eventData.awaitingCollaborators.map(event => (
      <li key={`collaboration:${event.id}`}>
        <button
          type="button"
          onClick={() => onOpenEvent(event.id)}
          className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
        >
          <span className="min-w-0">
            <span className="block font-semibold">
              {event.title}
            </span>

            <span className="block text-xs text-ink-2">
              Collaboration or submission requirements
            </span>
          </span>

          <ChevronRight
            size={16}
            className="shrink-0"
          />
        </button>
      </li>
    ))}

    {eventData.pendingInvitations.length > 0 && (
      <li>
        <button
          type="button"
          onClick={onMessages}
          className="flex w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2.5 text-left hover:ring-2 hover:ring-rose"
        >
          <span className="font-semibold">
            {eventData.pendingInvitations.length}
            {' collaboration '}
            {eventData.pendingInvitations.length === 1
              ? 'invitation'
              : 'invitations'}
          </span>

          <ChevronRight
            size={16}
            className="shrink-0"
          />
        </button>
      </li>
    )}
  </>
)}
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

                  

                 


{!hasAttention &&
  !eventData.loading &&
  !eventData.error && (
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