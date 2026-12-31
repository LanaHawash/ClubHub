import {
  useCallback,
  useRef,
  useState,
} from 'react'

import {
  getEventRevision,
  getPendingEventRevisionDecisions,
  decideEventRevisionCollaboration,
  approveEventRevision,
  rejectEventRevision,
} from '../api/events'

import { useEventAdminResource } from './useEventAdminResource'
import { useEventClubDirectory } from './useEventClubDirectory'
import { useConfirmation } from '../components/ConfirmationProvider'
type Options = {
  accessToken: string
  eventId: string
  revisionId: string
  accountId?: string
  clubId?: string
  staffDetail?: boolean
  onChanged: () => void
}

export type RevisionDecision =
  | 'ACCEPT'
  | 'DECLINE'
  | 'APPROVE'
  | 'REJECT'

// Staff club details have no account ID prop. Check the server's current
// assignments instead of inferring authority from a supervisor role.
async function assignedToStaff(
  accessToken: string,
  eventId: string,
  revisionId: string,
  round: number,
  signal?: AbortSignal,
) {
  let pages = 1
  for (let page = 1; page <= pages; page++) {
    signal?.throwIfAborted()
    const batch = await getPendingEventRevisionDecisions(
      accessToken, { page, limit: 100 }, signal,
    )
    if (batch.items.some(item =>
      item.kind === 'APPROVAL' && item.eventId === eventId &&
      item.revisionId === revisionId && item.round === round
    )) return true
    if (page === 1) pages = Math.ceil(batch.total / 100)
  }
  return false
}

/** One proposed change to an event, and what the signed-in person can answer. */
export function useEventRevisionDecision({
  accessToken,
  eventId,
  revisionId,
  accountId,
  clubId,
  staffDetail = false,
  onChanged,
}: Options) {
  const confirmAction = useConfirmation()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')

  const lock = useRef(false)

  const { clubs } = useEventClubDirectory()

  const load = useCallback(
    async (signal: AbortSignal) => {
      const result = await getEventRevision(
        accessToken,
        eventId,
        revisionId,
        signal,
      )

      if (
        result.event.id !== eventId ||
        result.revision.id !== revisionId
      ) {
        throw new Error(
          'Revision information does not match this request.',
        )
      }

      if (staffDetail && (
        result.revision.state === 'DRAFT' ||
        (result.access !== 'SUPERVISOR' && result.access !== 'DEANSHIP')
      )) throw new Error('This revision is unavailable for staff review.')

      const assigned = staffDetail &&
        result.revision.state === 'PENDING_APPROVAL' &&
        await assignedToStaff(accessToken, eventId, revisionId, result.revision.round, signal)
      return { ...result, assigned }
    },
    [accessToken, eventId, revisionId, staffDetail],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      eventId,
      revisionId,
      staffDetail,
    ]),
    load,
  )

  const revision = data?.revision

  const snapshot = revision?.snapshot

  const current =
    !!data &&
    data.event.status === 'PUBLISHED' &&
    !!data.event.registrationFrozenAt &&
    revision?.baseRevision === data.event.revision

  const canCollaborate =
    current &&
    data?.access === 'COLLABORATOR_ADMIN' &&
    revision?.state === 'AWAITING_COLLABORATORS' &&
    !!clubId &&
    revision.collaborators.some(
      item =>
        item.clubId === clubId &&
        item.status === 'PENDING',
    )

  const canReview =
    current &&
    (!staffDetail || data?.assigned) &&
    revision?.state === 'PENDING_APPROVAL' &&
    revision.approvals.some(
      item =>
        item.status === 'PENDING' &&
        item.supersededAt === null &&
        (
          (
            data?.access === 'DEANSHIP' &&
            item.reviewerType === 'DEANSHIP'
          ) ||
          (
            data?.access === 'SUPERVISOR' &&
            item.reviewerType === 'SUPERVISOR' &&
            (staffDetail
              ? data.assigned
              : !!accountId && item.reviewerAccountId === accountId)
          )
        ),
    )

  function clubName(id: string) {
    return clubs.find(
      club => club.id === id,
    )?.name ?? 'Another club'
  }

  async function decide(
    decision: RevisionDecision,
    // Pages with their own question pass the note and skip the browser's.
    asked?: { note: string },
  ) {
    const collaboration =
      decision === 'ACCEPT' ||
      decision === 'DECLINE'

    if (
      lock.current ||
      loading ||
      error ||
      !revision ||
      (
        collaboration
          ? !canCollaborate
          : !canReview
      )
    ) {
      return
    }

    const normalized = (asked?.note ?? note).trim()

    if (
      normalized.length > 1000 ||
      (
        decision === 'REJECT' &&
        !normalized
      )
    ) {
      setActionError(
        decision === 'REJECT'
          ? 'A rejection reason is required.'
          : 'Notes cannot exceed 1000 characters.',
      )

      return
    }

   const confirmed = asked !== undefined || (decision === 'DECLINE' || decision === 'REJECT'
    ? await confirmAction('The event stays exactly as it was approved.', {
    kind: 'care',
    character: 'stroll',
    title: 'Reject this change?',
    cancelLabel: 'Go back',
    confirmLabel: 'Reject',
  })
    : await confirmAction('The new details replace the old ones once everyone has approved.', {
    kind: 'good',
    character: 'calendar',
    title: 'Approve this change?',
    cancelLabel: 'Go back',
    confirmLabel: 'Approve',
  }))

    if (!confirmed || lock.current) return

lock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest = await getEventRevision(
        accessToken,
        eventId,
        revisionId,
      )

      if (
        latest.revision.id !== revisionId ||
        latest.event.id !== eventId ||
        latest.revision.state !== revision.state ||
        latest.revision.updatedAt !== revision.updatedAt ||
        latest.event.status !== 'PUBLISHED' ||
        !latest.event.registrationFrozenAt ||
        latest.event.revision !== revision.baseRevision ||
        latest.access !== data?.access
      ) {
        throw new Error(
          'This proposal has changed. Review the latest details before deciding.',
        )
      }

      if (staffDetail && !await assignedToStaff(
        accessToken, eventId, revisionId, latest.revision.round,
      )) {
        throw new Error('This decision is no longer assigned to you.')
      }

      if (collaboration && clubId) {
        if (
          !latest.revision.collaborators.some(
            item =>
              item.clubId === clubId &&
              item.status === 'PENDING',
          )
        ) {
          throw new Error(
            'This collaboration invitation has already been resolved.',
          )
        }

        await decideEventRevisionCollaboration(
          accessToken,
          eventId,
          revisionId,
          clubId,
          decision,
          normalized || undefined,
        )
      } else if (decision === 'APPROVE') {
        await approveEventRevision(
          accessToken,
          eventId,
          revisionId,
          normalized || undefined,
        )
      } else if (decision === 'REJECT') {
        await rejectEventRevision(
          accessToken,
          eventId,
          revisionId,
          normalized,
        )
      } else {
        throw new Error(
          'No authorized collaborating club selected.',
        )
      }

      setSuccess(
        'Your decision has been recorded successfully.',
      )

      setNote('')
      onChanged()
      return true
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to record the decision.',
      )
    } finally {
      lock.current = false
      setBusy(false)
      refresh()
    }
  }

  return {
    data, revision, snapshot, loading, error, refresh,
    note, setNote, busy, actionError, setActionError, success,
    canCollaborate, canReview, clubName, decide,
  }
}
