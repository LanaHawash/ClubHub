import {
  useCallback,
  useRef,
  useState,
} from 'react'

import {
  getEventCancellationRequests,
  requestEventCancellation,
  decideCancellationRecommendation,
  decideEventCancellation,
  cancelEventDirectly,
} from '../api/events'
import { useConfirmation } from '../components/ConfirmationProvider'
import type {
  EventCancellationRequest,
  EventCancellationList,
  OrganizerCancellationDecision,
  DeanshipCancellationDecision,
} from '../api/eventCancellation.types'

import { useEventAdminResource } from './useEventAdminResource'

type Options = {
  accessToken: string
  eventId: string
  onChanged: () => void
}

const PAGE_SIZE = 25

export function isActiveFormalRequest(
  request: EventCancellationRequest,
) {
  return (
    (
      request.kind === 'FORMAL' &&
      request.status === 'REQUESTED'
    ) ||
    (
      request.kind === 'RECOMMENDATION' &&
      request.status === 'FORWARDED'
    )
  )
}

export function isAwaitingDeanshipDecision(
  request: EventCancellationRequest,
) {
  if (request.deanshipDecisionAt) {
    return false
  }

  return (
    request.status === 'REQUESTED' ||
    request.status === 'FORWARDED' ||
    (
      request.kind === 'RECOMMENDATION' &&
      request.status === 'DECLINED' &&
      request.organizerDecisionAt !== null
    )
  )
}

/** Requests to cancel an event, and what the signed-in person can do with them. */
export function useEventCancellation({
  accessToken,
  eventId,
  onChanged,
}: Options) {
  const [page, setPage] = useState(1)

  const [reason, setReason] = useState('')

  const [directReason, setDirectReason] =
    useState('')

  const [decisionNotes, setDecisionNotes] =
    useState<Record<string, string>>({})

  const [busy, setBusy] = useState(false)

  const [actionError, setActionError] =
    useState('')

  const [success, setSuccess] = useState('')

  const actionLock = useRef(false)
const confirmAction = useConfirmation()
  const load = useCallback(
    async (signal: AbortSignal) => {
      const result =
        await getEventCancellationRequests(
          accessToken,
          eventId,
          {
            page,
            limit: PAGE_SIZE,
          },
          signal,
        )

      if (result.event.id !== eventId) {
        throw new Error(
          'Cancellation information does not match this event.',
        )
      }

      return result
    },
    [accessToken, eventId, page],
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
      page,
    ]),
    load,
  )

  const primary =
    data?.access === 'PRIMARY_ADMIN'

  const deanship =
    data?.access === 'DEANSHIP'

  const canCancelDirectly =
    deanship &&
    data?.permissions.canCancelDirectly === true &&
    !loading &&
    !error

  const cancelled =
    data?.event.status === 'CANCELLED'

  const visibleActiveRequest =
    data?.items.some(
      isActiveFormalRequest,
    ) ?? false

  const visibleRecommendation =
    data?.items.some(
      request =>
        request.kind === 'RECOMMENDATION' &&
        (
          request.status === 'REQUESTED' ||
          request.status === 'FORWARDED'
        ),
    ) ?? false

  const canRequest =
    data?.permissions.canRequestCancellation ===
      true &&
    !error &&
    !loading &&
    (
      primary
        ? !visibleActiveRequest
        : !visibleRecommendation
    )

  const maxPage = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / PAGE_SIZE),
  )

  async function loadLatestRequests() {
    const first =
      await getEventCancellationRequests(
        accessToken,
        eventId,
        {
          page: 1,
          limit: 100,
        },
      )

    if (first.event.id !== eventId) {
      throw new Error(
        'Cancellation information does not match this event.',
      )
    }

    const items = [...first.items]

    const pages = Math.ceil(
      first.total / first.limit,
    )

    for (
      let nextPage = 2;
      nextPage <= pages;
      nextPage++
    ) {
      const next =
        await getEventCancellationRequests(
          accessToken,
          eventId,
          {
            page: nextPage,
            limit: first.limit,
          },
        )

      if (next.event.id !== eventId) {
        throw new Error(
          'Cancellation information does not match this event.',
        )
      }

      items.push(...next.items)
    }

    const latest: EventCancellationList = {
      ...first,
      items,
    }

    return latest
  }

  async function submitRequest(alreadyAsked = false) {
    if (
      actionLock.current ||
      !canRequest
    ) {
      return
    }

    const normalized = reason.trim()

    if (
      !normalized ||
      normalized.length > 1000
    ) {
      setActionError(
        'Enter a cancellation reason of 1–1000 characters.',
      )
      return
    }

    const confirmed = alreadyAsked || (primary
    ? await confirmAction('The Deanship decides. The event stays open until then.', {
    kind: 'ask',
    character: 'post',
    title: 'Send this request?',
    cancelLabel: 'Go back',
    confirmLabel: 'Send request',
  })
    : await confirmAction('The organizing club reads it first and decides whether to pass it on.', {
    kind: 'ask',
    character: 'post',
    title: 'Send your suggestion?',
    cancelLabel: 'Go back',
    confirmLabel: 'Send suggestion',
  }))

   if (!confirmed || actionLock.current) return

actionLock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest =
        await loadLatestRequests()

      if (
        !latest.permissions.canRequestCancellation
      ) {
        throw new Error(
          'Cancellation requests are no longer available for this event.',
        )
      }

      const active =
        latest.access === 'PRIMARY_ADMIN'
          ? latest.items.some(
              isActiveFormalRequest,
            )
          : latest.items.some(
              request =>
                request.kind ===
                  'RECOMMENDATION' &&
                (
                  request.status ===
                    'REQUESTED' ||
                  request.status ===
                    'FORWARDED'
                ),
            )

      if (active) {
        throw new Error(
          'An active cancellation request already exists.',
        )
      }

      const result =
        await requestEventCancellation(
          accessToken,
          eventId,
          normalized,
        )

      setReason('')

      setSuccess(
        result.existingRequest
          ? 'An active cancellation request already exists.'
          : result.request.kind === 'FORMAL'
            ? 'Cancellation request submitted to Deanship. The event has not been cancelled.'
            : 'Cancellation recommendation submitted.',
      )

      setPage(1)

      onChanged()
      return true
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to submit cancellation request.',
      )
    } finally {
      actionLock.current = false
      setBusy(false)
      refresh()
    }
  }

  async function decideRecommendation(
    request: EventCancellationRequest,
    decision: OrganizerCancellationDecision,
    alreadyAsked = false,
  ) {
    if (
      actionLock.current ||
      error ||
      loading ||
      !data?.permissions.canDecideRecommendation ||
      request.kind !== 'RECOMMENDATION' ||
      request.status !== 'REQUESTED'
    ) {
      return
    }

    const note =
      decisionNotes[request.id]?.trim() ?? ''

    if (note.length > 1000) {
      setActionError(
        'Decision notes cannot exceed 1000 characters.',
      )
      return
    }

    const confirmed = alreadyAsked || (decision === 'FORWARD'
    ? await confirmAction('They make the final decision about this event.', {
    kind: 'ask',
    character: 'post',
    title: 'Send to the Deanship?',
    cancelLabel: 'Go back',
    confirmLabel: 'Send to the Deanship',
  })
    : await confirmAction('The event goes ahead unless the Deanship cancels it.', {
    kind: 'care',
    character: 'stroll',
    title: 'Decline this suggestion?',
    cancelLabel: 'Go back',
    confirmLabel: 'Decline',
  }))

   if (!confirmed || actionLock.current) return

actionLock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest =
        await loadLatestRequests()

      const current = latest.items.find(
        item => item.id === request.id,
      )

      if (
        !latest.permissions.canDecideRecommendation ||
        !current ||
        current.kind !== 'RECOMMENDATION' ||
        current.status !== 'REQUESTED'
      ) {
        throw new Error(
          'This recommendation is no longer awaiting an organizer decision.',
        )
      }

      if (
        decision === 'FORWARD' &&
        latest.items.some(
          item =>
            item.id !== request.id &&
            isActiveFormalRequest(item),
        )
      ) {
        throw new Error(
          'Another formal cancellation request is already active.',
        )
      }

      await decideCancellationRecommendation(
        accessToken,
        eventId,
        request.id,
        decision,
        note || undefined,
      )

      setDecisionNotes(previous => {
        const next = { ...previous }
        delete next[request.id]
        return next
      })

      setSuccess(
        decision === 'FORWARD'
          ? 'Recommendation forwarded to Deanship.'
          : 'Recommendation declined. Deanship may still independently review it.',
      )

      onChanged()
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to record recommendation decision.',
      )
    } finally {
      actionLock.current = false
      setBusy(false)
      refresh()
    }
  }

  async function decideAsDeanship(
    request: EventCancellationRequest,
    decision: DeanshipCancellationDecision,
  ) {
    if (
      actionLock.current ||
      loading ||
      error ||
      !deanship ||
      !data?.permissions.canDecideCancellation ||
      !isAwaitingDeanshipDecision(request)
    ) {
      return
    }

    const note =
      decisionNotes[request.id]?.trim() ?? ''

    if (note.length > 1000) {
      setActionError(
        'Decision notes cannot exceed 1000 characters.',
      )
      return
    }

    const confirmed = (decision === 'APPROVE'
    ? await confirmAction(`${data.event.title} will not take place.`, {
    kind: 'care',
    character: 'bell',
    title: 'Cancel this event?',
    points: [['users', 'Everyone registered loses their place.'], ['cash', 'Students who paid get their money back.'], ['lock', 'This cannot be undone.']],
    cancelLabel: 'Keep the event',
    confirmLabel: 'Cancel the event',
    name: data.event.title,
  })
    : await confirmAction('The club\'s request is declined and the event goes ahead.', {
    kind: 'good',
    character: 'calendar',
    title: 'Keep this event?',
    cancelLabel: 'Go back',
    confirmLabel: 'Keep the event',
  }))

   if (!confirmed || actionLock.current) return

actionLock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest = await loadLatestRequests()

      const current = latest.items.find(
        item => item.id === request.id,
      )

      if (
        latest.access !== 'DEANSHIP' ||
        !latest.permissions.canDecideCancellation ||
        latest.event.revision !== data.event.revision ||
        !current ||
        current.updatedAt !== request.updatedAt ||
        !isAwaitingDeanshipDecision(current)
      ) {
        throw new Error(
          'This cancellation request has changed. Review the latest information before deciding.',
        )
      }

      const result = await decideEventCancellation(
        accessToken,
        eventId,
        request.id,
        decision,
        note || undefined,
      )

      setDecisionNotes(previous => {
        const next = { ...previous }
        delete next[request.id]
        return next
      })

      setSuccess(
        result.event.status === 'CANCELLED'
          ? 'Event officially cancelled. Applicable refunds require settlement.'
          : 'Cancellation request declined. The event remains published.',
      )

      setPage(1)
      onChanged()
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to record cancellation decision.',
      )
    } finally {
      actionLock.current = false
      setBusy(false)
      refresh()
    }
  }

  async function submitDirectCancellation(alreadyAsked = false) {
    if (
      actionLock.current ||
      !canCancelDirectly ||
      !data
    ) {
      return
    }

    const normalized = directReason.trim()

    if (
      !normalized ||
      normalized.length > 1000
    ) {
      setActionError(
        'Enter a cancellation reason of 1–1000 characters.',
      )
      return
    }

    const confirmed = alreadyAsked || await confirmAction(`The club did not ask for this. ${data.event.title} will not take place.`, {
    kind: 'care',
    character: 'bell',
    title: 'Cancel this event?',
    points: [['users', 'Everyone registered loses their place.'], ['cash', 'Students who paid get their money back.'], ['lock', 'This cannot be undone.']],
    cancelLabel: 'Keep the event',
    confirmLabel: 'Cancel the event',
    name: data.event.title,
  })

   if (!confirmed || actionLock.current) return

actionLock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest =
        await getEventCancellationRequests(
          accessToken,
          eventId,
          {
            page: 1,
            limit: 1,
          },
        )

      if (
        latest.event.id !== eventId ||
        latest.access !== 'DEANSHIP' ||
        !latest.permissions.canCancelDirectly ||
        latest.event.revision !== data.event.revision
      ) {
        throw new Error(
          'The event has changed or is no longer eligible for cancellation.',
        )
      }

      const result = await cancelEventDirectly(
        accessToken,
        eventId,
        normalized,
      )

      setDirectReason('')

      setSuccess(
        result.alreadyCancelled
          ? 'This event has already been cancelled.'
          : 'Event officially cancelled. Applicable refunds require settlement.',
      )

      setPage(1)
      onChanged()
      return true
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to cancel the event.',
      )
    } finally {
      actionLock.current = false
      setBusy(false)
      refresh()
    }
  }

  return {
    page, setPage, maxPage,
    reason, setReason, directReason, setDirectReason,
    decisionNotes, setDecisionNotes,
    busy, loading, error, actionError, success,
    data, primary, deanship, cancelled,
    canRequest, canCancelDirectly, visibleActiveRequest,
    submitRequest, decideRecommendation, decideAsDeanship, submitDirectCancellation,
    refresh,
  }
}
