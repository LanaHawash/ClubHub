import { useCallback, useState } from 'react'
import {
  getEventApprovalHistory,
  getEventCancellationRequests,
  getEventRevision,
  getEventRevisions,
} from '../api/events'
import type { EventApproval, ManagementEvent } from '../api/events.types'
import type { EventCancellationRequest } from '../api/eventCancellation.types'
import type { EventRevisionSummary } from '../api/eventRevisions.types'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { formatAdminDate } from '../utils/clubAdminFormat'
import { AdminDialog, Pill } from './ClubAdminUI'
import EventRevisionDetails from './EventRevisionDetails'

type Props = {
  accessToken: string
  event: ManagementEvent
  open: boolean
  onClose: () => void
}

type Entry = {
  id: string
  at: string
  text: string
  note?: string | null
  revisionId?: string
}

const PAGE = 100

/** Collects every page of a list. */
async function all<T>(
  load: (page: number) => Promise<{ items: T[]; total: number }>,
) {
  const first = await load(1)
  const items = [...first.items]
  for (let page = 2; page <= Math.ceil(first.total / PAGE); page++) {
    items.push(...(await load(page)).items)
  }
  return items
}

function reviewer(approval: EventApproval) {
  if (approval.reviewerType === 'DEANSHIP') return 'The Deanship'
  return approval.reviewerDisplayName || approval.supervisor?.fullName || 'The supervisor'
}

function changeText(change: EventRevisionSummary) {
  switch (change.state) {
    case 'APPLIED': return 'A change to the plan was approved'
    case 'REJECTED': return 'A change to the plan was turned down'
    case 'SUPERSEDED': return 'A change to the plan was taken back or replaced'
    case 'DRAFT': return 'A change to the plan was saved, not sent'
    default: return 'A change to the plan was sent for approval'
  }
}

function cancellationEntries(request: EventCancellationRequest): Entry[] {
  const entries: Entry[] = [{
    id: `${request.id}:asked`,
    at: request.createdAt,
    text: request.kind === 'FORMAL'
      ? 'The club asked to cancel the event'
      : 'Someone suggested cancelling the event',
    note: request.reason,
  }]
  if (request.organizerDecisionAt) {
    entries.push({
      id: `${request.id}:club`,
      at: request.organizerDecisionAt,
      text: request.status === 'DECLINED' && !request.deanshipDecisionAt
        ? 'The club declined the suggestion to cancel'
        : 'The club answered the suggestion to cancel',
      note: request.organizerDecisionNote,
    })
  }
  if (request.deanshipDecisionAt) {
    entries.push({
      id: `${request.id}:deanship`,
      at: request.deanshipDecisionAt,
      text: request.status === 'APPROVED'
        ? 'The Deanship cancelled the event'
        : 'The Deanship decided not to cancel the event',
      note: request.deanshipDecisionNote,
    })
  }
  return entries
}

function RevisionDetail({ accessToken, event, revisionId }: {
  accessToken: string
  event: ManagementEvent
  revisionId: string
}) {
  const load = useCallback(
    (signal: AbortSignal) => getEventRevision(accessToken, event.id, revisionId, signal),
    [accessToken, event.id, revisionId],
  )
  const { data, loading, error } = useEventAdminResource(
    JSON.stringify([accessToken, event.id, revisionId, 'history-detail']),
    load,
    { pollIntervalMs: false },
  )
  if (error) return <p role="alert" className="mt-2 text-sm text-[#6e1630]">{error}</p>
  if (loading || !data) return <p role="status" className="mt-2 text-sm text-ink-2">Loading…</p>
  return <EventRevisionDetails revision={data.revision} event={event} />
}

/** Approvals, changes and cancellation requests in one list, newest first. */
export default function EventHistory({ accessToken, event, open, onClose }: Props) {
  const [shown, setShown] = useState<string | null>(null)
  const hasApprovals = event.approvalRound > 0
  const published = event.status === 'PUBLISHED' || event.status === 'CANCELLED'

  const load = useCallback(async (signal: AbortSignal) => {
    const [approvals, changes, cancellations] = await Promise.all([
      hasApprovals ? getEventApprovalHistory(accessToken, event.id, signal) : null,
      published
        ? all(page => getEventRevisions(accessToken, event.id, { page, limit: PAGE }, signal))
        : [],
      published
        ? all(page => getEventCancellationRequests(accessToken, event.id, { page, limit: PAGE }, signal))
        : [],
    ])
    const entries: Entry[] = [
      // Approvals of a later change are listed with that change.
      ...(approvals?.approvals ?? [])
        .filter(approval => approval.decidedAt)
        .map(approval => ({
          id: approval.id,
          at: approval.decidedAt!,
          text: `${reviewer(approval)} ${approval.status === 'REJECTED'
            ? 'sent the event back'
            : approval.status === 'APPROVED' ? 'approved the event' : 'answered an earlier version'}`,
          note: approval.note,
        })),
      ...changes.map(change => ({
        id: change.id,
        at: change.resolvedAt ?? change.submittedAt ?? change.createdAt,
        text: changeText(change),
        note: change.note,
        revisionId: change.id,
      })),
      ...cancellations.flatMap(cancellationEntries),
    ]
    return entries
  }, [accessToken, event.id, hasApprovals, published])

  const { data, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, event.id, event.updatedAt, event.approvalRound, 'history']),
    load,
    { enabled: open, pollIntervalMs: false },
  )

  const entries: Entry[] = [
    ...(data ?? []),
    ...(event.publishedAt ? [{ id: 'published', at: event.publishedAt, text: 'The event was published' }] : []),
    ...(event.submittedAt ? [{ id: 'sent', at: event.submittedAt, text: 'The event was sent for approval' }] : []),
    ...event.collaborators
      .filter(item => item.respondedAt)
      .map(item => ({
        id: item.id,
        at: item.respondedAt!,
        text: `${item.club.name} ${item.status === 'DECLINED' ? 'declined to co-host' : 'agreed to co-host'}`,
        note: item.responseNote,
      })),
    { id: 'created', at: event.createdAt, text: 'The event was created' },
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return (
    <AdminDialog open={open} title="History" onClose={onClose}>
      {loading && <p role="status" className="pb-3 text-ink-2">Loading…</p>}
      {error && (
        <div role="alert" className="pb-3">
          <p className="text-[#6e1630]">{error}</p>
          <Pill tone="ghost" className="mt-2" onClick={refresh}>Try again</Pill>
        </div>
      )}
      <ul>
        {entries.map(entry => (
          <li key={entry.id} className="flex gap-3.5 border-t border-ink/10 py-3">
            <time dateTime={entry.at} className="w-24 shrink-0 text-sm leading-6 text-ink-2">
              {formatAdminDate(entry.at)}
            </time>
            <div className="min-w-0 flex-1">
              <p>{entry.text}</p>
              {entry.note && (
                <p className="mt-1 whitespace-pre-wrap break-words text-ink-2">{entry.note}</p>
              )}
              {entry.revisionId && (
                <button
                  type="button"
                  aria-expanded={shown === entry.revisionId}
                  className="mt-1 min-h-11 text-sm font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-rose"
                  onClick={() => setShown(shown === entry.revisionId ? null : entry.revisionId!)}
                >
                  {shown === entry.revisionId ? 'Hide the change' : 'See the change'}
                </button>
              )}
              {entry.revisionId && shown === entry.revisionId && (
                <RevisionDetail accessToken={accessToken} event={event} revisionId={entry.revisionId} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </AdminDialog>
  )
}
