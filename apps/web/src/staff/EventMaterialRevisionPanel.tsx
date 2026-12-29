import type {
  ManagementEvent,
} from '../api/events.types'

import type {
  EventRevisionState,
} from '../api/eventRevisions.types'

import EventRevisionDecisionPanel from './EventRevisionDecisionPanel'

import {
  Btn,
  Chip,
  Panel,
} from './EventAdminUI'

import { useEventRevisions } from '../hooks/useEventRevisions'

type Props = {
  accessToken: string
  event: ManagementEvent
  onChanged: () => void
}

const labels: Record<EventRevisionState, string> = {
  DRAFT: 'Draft',
  AWAITING_COLLABORATORS:
    'Awaiting collaborating clubs',
  PENDING_APPROVAL:
    'Awaiting approval',
  APPLIED:
    'Approved and applied',
  REJECTED:
    'Rejected',
  SUPERSEDED:
    'Superseded',
}

function stateTone(state: EventRevisionState) {
  if (state === 'APPLIED') {
    return 'bg-mint text-ink'
  }

  if (state === 'REJECTED') {
    return 'bg-rose-soft text-ink'
  }

  if (
    state === 'AWAITING_COLLABORATORS' ||
    state === 'PENDING_APPROVAL'
  ) {
    return 'bg-butter text-ink'
  }

  return 'bg-paper-2 text-ink-2'
}

function formatDate(value: string | null) {
  if (!value) return 'Not specified'

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Hebron',
    },
  ).format(new Date(value))
}

export default function EventMaterialRevisionPanel(props: Props) {
  const { accessToken, event, onChanged } = props
  const {
    page, setPage, maxPage,
    setSelectedId, selectedId,
    busy, loading, error, actionError, success,
    data, active, visibleHistory,
    staff, refresh,
  } = useEventRevisions(props)

  return (
    <Panel
      title="Material event revisions"
      className="mt-6"
    >
      <p className="text-sm text-ink-2">
        Published revision {event.revision}.
        Material changes require renewed consent
        and approval before publication.
      </p>

      {event.registrationFrozenAt && (
        <div className="mt-4 rounded-2xl bg-butter/50 p-4">
          <p className="font-semibold">
            Registration temporarily frozen
          </p>

          <p className="mt-1 text-sm">
            A material revision is under review.
            The existing approved event remains
            authoritative.
          </p>
        </div>
      )}

      {success && (
        <p
          role="status"
          className="mt-4 rounded-xl bg-mint/40 p-3 text-sm"
        >
          {success}
        </p>
      )}

      {(error || actionError) && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {actionError || error}
        </p>
      )}

      {loading && (
        <p role="status" className="mt-3 text-sm">
          Loading material revisions…
        </p>
      )}

      {staff && data && !active && (
        <p className="mt-3 text-sm text-ink-2">No active revision available.</p>
      )}

      {active && (
        <div className="mt-4 rounded-xl border border-ink/10 p-4">
          <p className="font-semibold">
            Active proposed revision {active.proposedRevision}
          </p>

          <Chip className={stateTone(active.state)}>
            {labels[active.state]}
          </Chip>

          <p className="mt-2 text-sm text-ink-2">
            Collaborators: {active.collaborationSummary.accepted}
            /{active.collaborationSummary.total} accepted
          </p>

          <p className="text-sm text-ink-2">
            Approvals: {active.approvalSummary.approved}
            /{active.approvalSummary.total} approved
          </p>

          <Btn
            className="mt-3"
            v="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setSelectedId(active.id)}
          >
            View active revision
          </Btn>
        </div>
      )}

      {staff && selectedId && (
        <EventRevisionDecisionPanel
          key={selectedId}
          accessToken={accessToken}
          eventId={event.id}
          revisionId={selectedId}
          staffDetail
          onClose={() => setSelectedId(null)}
          onChanged={() => {
            setSelectedId(null)
            onChanged()
          }}
        />
      )}

      {data && (
        <div className="mt-6">
          <h3 className="mb-3 font-semibold">
            Revision history
          </h3>

          {visibleHistory.length === 0 && (
            <p className="text-sm text-ink-2">
              No material revisions recorded.
            </p>
          )}

          <div className="space-y-2">
            {visibleHistory.map(item => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/10 p-3"
              >
                <div>
                  <p className="font-semibold">
                    Revision {item.proposedRevision}
                  </p>

                  <p className="text-xs text-ink-2">
                    {formatDate(item.createdAt)}
                  </p>

                  <Chip className={stateTone(item.state)}>
                    {labels[item.state]}
                  </Chip>
                </div>

                <Btn
                  size="sm"
                  v="ghost"
                  disabled={busy}
                  onClick={() => setSelectedId(item.id)}
                >
                  View
                </Btn>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-sm text-ink-2">
              Page {page} of {maxPage}
            </span>

            <div className="flex gap-2">
              <Btn
                v="ghost"
                size="sm"
                disabled={busy || page <= 1}
                onClick={() => setPage(n => n - 1)}
              >
                Previous
              </Btn>

              <Btn
                v="ghost"
                size="sm"
                disabled={busy || page >= maxPage}
                onClick={() => setPage(n => n + 1)}
              >
                Next
              </Btn>
            </div>
          </div>
        </div>
      )}

      <Btn
        className="mt-4"
        v="ghost"
        size="sm"
        disabled={busy || loading}
        onClick={refresh}
      >
        Refresh revisions
      </Btn>
    </Panel>
  )
}
