import {
  Btn,
  Empty,
  PageHead,
  Panel,
  Stat,
} from './EventAdminUI'

import {
  useDeanshipOverview,
} from '../hooks/useDeanshipOverview'

import type {
  StaffEventApprovalsData,
} from '../hooks/useStaffEventApprovals'

import {
  formatEventDate,
} from '../utils/eventDates'

type Props = {
  accessToken: string

  approvals: StaffEventApprovalsData

  onOpenApprovals: () => void
  onOpenSupervisors: () => void
}

export default function DeanshipOverview({
  accessToken,
  approvals,
  onOpenApprovals,
  onOpenSupervisors,
}: Props) {
  const {
    data,
    loading,
    error,
    refresh,
  } = useDeanshipOverview(accessToken)

  const ready =
    !loading && !error && data !== null

  const active = ready
    ? data.activeClubs
    : '—'

  const archived = ready
    ? data.archivedClubs
    : null

  const members = ready
    ? data.members
    : '—'

  const upcoming = ready
    ? data.upcomingEvents
    : '—'

  return (
    <>
      <PageHead
        eyebrow="Deanship"
        title={
          <>
            Good to see you,{' '}
            <em className="text-rose">
              Dean's office
            </em>
            .
          </>
        }
        sub="Every club, every event waiting on a decision, and who supervises what."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

        <Stat
          label="Active clubs"
          value={active}
          hint={
            archived === null
              ? undefined
              : `${archived} archived`
          }
        />

        <Stat
          label="Members"
          value={members}
          tone="bg-lilac/40"
          hint="Across these clubs"
        />

        <Stat
          label="Upcoming events"
          value={upcoming}
          tone="bg-mint/60"
        />

        <Stat
          label="Budgets held"
          value="—"
          tone="bg-butter/60"
          hint="Memberships + events − expenses"
        />

      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 text-sm text-rose"
        >
          {error}

          <button
            type="button"
            onClick={refresh}
            className="ml-2 font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">

        <Panel
          title="Waiting for your decision"
          action={
            <Btn
              size="sm"
              v="ghost"
              onClick={onOpenApprovals}
            >
              Open approvals
            </Btn>
          }
        >

          {approvals.loading ? (
            <p className="text-sm text-ink-2">
              Loading approvals…
            </p>
          ) : approvals.error ? (
            <div role="alert">
              <p className="text-sm text-ink-2">
                Unable to load approvals.
              </p>

              <Btn
                size="sm"
                v="ghost"
                className="mt-3"
                disabled={approvals.refreshing}
                onClick={approvals.refresh}
              >
                Retry
              </Btn>
            </div>
          ) : approvals.pending.length === 0 ? (
            <Empty
              title="All clear"
              body="No event is waiting on you."
            />
          ) : (
            <ul className="space-y-3">
              {approvals.pending.map(item => {
                const e = item.event

                const clubs = [
                  e.club.name,

                  ...e.collaborators
                    .filter(
                      collaborator =>
                        collaborator.status ===
                          'ACCEPTED' &&
                        collaborator.acceptedRevision ===
                          e.revision,
                    )
                    .map(
                      collaborator =>
                        collaborator.club.name,
                    ),
                ]

                return (
                  <li
                    key={item.approvalId}
                    className="rounded-2xl bg-paper p-4"
                  >
                    <p className="font-semibold">
                      {e.title}
                    </p>

                    <p className="text-sm text-ink-2">
                      {clubs.join(' + ')}
                      {' · '}
                      {formatEventDate(e)}
                    </p>
                  </li>
                )
              })}
            </ul>
          )}

        </Panel>

        <Panel title="Supervisors">

          {loading ? (
            <p className="text-sm text-ink-2">
              Loading supervisors…
            </p>
          ) : error ? (
            <p className="text-sm text-ink-2">
              Supervisor information unavailable.
            </p>
          ) : !data?.supervisors.length ? (
            <p className="text-sm text-ink-2">
              No supervisors assigned.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">

              {data.supervisors.map(supervisor => (
                <li key={supervisor.id}>

                  <button
                    type="button"
                    onClick={onOpenSupervisors}
                    className="flex w-full items-center justify-between rounded-xl bg-paper px-4 py-3 text-left hover:ring-2 hover:ring-rose"
                  >
                    <span className="font-semibold">
                      {supervisor.name}
                    </span>

                    <span className="text-ink-2">
                      {supervisor.clubCount}
                      {' '}
                      {supervisor.clubCount === 1
                        ? 'club'
                        : 'clubs'}

                      {!supervisor.active &&
                        ' · deactivated'}
                    </span>
                  </button>

                </li>
              ))}

            </ul>
          )}

        </Panel>

      </div>
    </>
  )
}