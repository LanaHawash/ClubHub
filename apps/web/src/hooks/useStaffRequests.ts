import { useCallback, useMemo } from 'react'

import {
  EventApiError,
  getEventCancellationRequests,
  getEventRevision,
  getEventRoster,
  getManagedEvent,
  getMyEventNotifications,
  getPendingEventRevisionDecisions,
} from '../api/events'
import type { EventCancellationRequest } from '../api/eventCancellation.types'
import type { EventNotification } from '../api/eventParticipation.types'
import type { ManagementEvent } from '../api/events.types'
import { parseEventNotificationTarget } from '../utils/eventNotificationTarget'
import {
  acceptedCoHosts,
  type CancellationRequest,
  type ChangeRequest,
  type StaffRequest,
} from '../utils/staffRequests'
import { useEventAdminResource } from './useEventAdminResource'
import { isAwaitingDeanshipDecision } from './useEventCancellation'
import { loadAllPages, type StaffEventApprovalsData } from './useStaffEventApprovals'

/** An event that is gone or no longer theirs is skipped; other failures are reported. */
async function ifAllowed<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work
  } catch (cause) {
    if (cause instanceof EventApiError && (cause.status === 403 || cause.status === 404)) return null
    throw cause
  }
}

/** Extra information that must not hide the request itself when it fails. */
const ifAvailable = <T,>(work: Promise<T>): Promise<T | null> => work.catch(() => null)

/**
 * There is no list of every cancellation request, so the Deanship's own
 * notifications say which events to look at. The requests decide the rest.
 */
function eventsWithCancellation(notices: EventNotification[]) {
  const answered = new Set<string>()
  const asked = new Map<string, string>()
  for (const notice of notices) {
    if (!notice.eventId) continue
    const target = parseEventNotificationTarget(notice.targetReference)
    if (notice.kind === 'EVENT_CANCELLED') answered.add(notice.eventId)
    if (target?.kind !== 'event-cancellation') continue
    if (/^CANCELLATION_REQUEST_(APPROVED|DECLINED)$/.test(notice.kind)) answered.add(target.id)
    else asked.set(target.id, notice.eventId)
  }
  return [...new Set([...asked]
    .filter(([requestId, eventId]) => !answered.has(requestId) && !answered.has(eventId))
    .map(([, eventId]) => eventId))]
}

async function loadCancellations(accessToken: string, signal: AbortSignal) {
  const notices = await loadAllPages(
    (page, limit) => getMyEventNotifications(accessToken, { page, limit }, signal),
    signal,
  )
  const lists = await Promise.all(eventsWithCancellation(notices).map(eventId =>
    ifAllowed(loadAllPages(async (page, limit) => {
      const list = await getEventCancellationRequests(accessToken, eventId, { page, limit }, signal)
      return list.permissions.canDecideCancellation ? list : { items: [], total: 0 }
    }, signal))))
  return lists.flatMap(list => list ?? []).filter(isAwaitingDeanshipDecision)
}

function clubsOf(event: ManagementEvent | null) {
  return {
    clubName: event?.club.name ?? 'The organizing club',
    coHosts: event?.collaborators
      .filter(item => item.status === 'ACCEPTED')
      .map(item => item.club.name) ?? [],
    date: event ? event.startsAt ?? event.startDate : null,
    event,
  }
}

async function loadRequests(
  accessToken: string,
  isDeanship: boolean,
  approvalEventIds: string[],
  signal: AbortSignal,
) {
  const [decisions, cancellations] = await Promise.all([
    loadAllPages(
      (page, limit) => getPendingEventRevisionDecisions(accessToken, { page, limit }, signal),
      signal,
    ).then(items => items.filter(item => item.kind === 'APPROVAL')),
    isDeanship ? loadCancellations(accessToken, signal) : [] as EventCancellationRequest[],
  ])

  const eventIds = [...new Set([
    ...approvalEventIds,
    ...decisions.map(item => item.eventId),
    ...cancellations.map(item => item.eventId),
  ])]
  const events = new Map(await Promise.all(eventIds.map(async eventId =>
    [eventId, await ifAvailable(getManagedEvent(accessToken, eventId, signal))] as const)))

  const changes: ChangeRequest[] = await Promise.all(decisions.map(async decision => ({
    key: `change:${decision.revisionId}`,
    kind: 'change',
    eventId: decision.eventId,
    title: decision.eventTitle,
    sentAt: decision.submittedAt,
    decision,
    revision: (await ifAvailable(
      getEventRevision(accessToken, decision.eventId, decision.revisionId, signal),
    ))?.revision ?? null,
    ...clubsOf(events.get(decision.eventId) ?? null),
  })))

  const toCancel: CancellationRequest[] = await Promise.all(cancellations.map(async request => ({
    key: `cancellation:${request.id}`,
    kind: 'cancellation',
    eventId: request.eventId,
    title: events.get(request.eventId)?.title ?? 'An event',
    sentAt: request.createdAt,
    request,
    registered: (await ifAvailable(
      getEventRoster(accessToken, request.eventId, { page: 1, limit: 1 }, signal),
    ))?.summary.confirmedAttendeeCount ?? null,
    ...clubsOf(events.get(request.eventId) ?? null),
  })))

  return { events, requests: [...changes, ...toCancel] }
}

/** Everything waiting for this person: new events, changes and cancellations. */
export function useStaffRequests(
  accessToken: string,
  isDeanship: boolean,
  approvals: StaffEventApprovalsData,
) {
  const { pending, refresh: refreshApprovals } = approvals
  const eventIds = pending.map(item => item.event.id).sort().join()

  const load = useCallback(
    (signal: AbortSignal) => loadRequests(
      accessToken, isDeanship, eventIds ? eventIds.split(',') : [], signal,
    ),
    [accessToken, isDeanship, eventIds],
  )
  const others = useEventAdminResource(
    JSON.stringify([accessToken, isDeanship, eventIds, 'staff-requests']),
    load,
    { pollIntervalMs: 30_000, enabled: !approvals.loading },
  )
  const { data, refresh: refreshOthers } = others

  const items = useMemo<StaffRequest[]>(() => [
    ...pending.map(approval => ({
      key: `event:${approval.approvalId}`,
      kind: 'event' as const,
      eventId: approval.event.id,
      title: approval.event.title,
      clubName: approval.event.club.name,
      coHosts: acceptedCoHosts(approval.event),
      date: approval.event.startsAt ?? approval.event.startDate,
      sentAt: approval.event.submittedAt,
      event: data?.events.get(approval.event.id) ?? null,
      approval,
    })),
    ...(data?.requests ?? []),
  ].sort((a, b) => Date.parse(a.sentAt ?? '') - Date.parse(b.sentAt ?? '') || 0), [pending, data])

  const refresh = useCallback(() => {
    refreshApprovals()
    refreshOthers()
  }, [refreshApprovals, refreshOthers])

  return {
    items,
    count: items.length,
    loading: approvals.loading || others.loading,
    /** When this is set, the list may be missing some requests. */
    error: approvals.error || others.error || '',
    refresh,
  }
}

export type StaffRequestsData = ReturnType<typeof useStaffRequests>
