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


import type {
  EventCancellationRequest,
  EventCancellationList,
  OrganizerCancellationDecision,
  DeanshipCancellationDecision,
} from '../api/eventCancellation.types'

import { useEventAdminResource } from '../hooks/useEventAdminResource'

import {
  Btn,
  Chip,
  Panel,
  Field,
} from './EventAdminUI'

import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  eventId: string
  onChanged: () => void
}

const PAGE_SIZE = 25

const dateFormatter = new Intl.DateTimeFormat(
  'en-GB',
  {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Hebron',
  },
)

function formatDate(value: string | null) {
  if (!value) return '—'

  const date = new Date(value)

  return Number.isNaN(date.getTime())
    ? '—'
    : dateFormatter.format(date)
}

function statusLabel(
  request: EventCancellationRequest,
) {
  switch (request.status) {
    case 'REQUESTED':
      return request.kind === 'FORMAL'
        ? 'Awaiting Deanship decision'
        : 'Recommendation submitted'

    case 'FORWARDED':
      return 'Forwarded to Deanship'

    case 'DECLINED':
      return request.deanshipDecisionAt
        ? 'Declined by Deanship'
        : 'Declined by organizer'

    case 'APPROVED':
      return 'Cancellation approved'

    case 'SUPERSEDED':
      return 'Superseded'

    default:
      return request.status
  }
}

function statusTone(
  request: EventCancellationRequest,
) {
  switch (request.status) {
    case 'REQUESTED':
    case 'FORWARDED':
      return 'bg-butter text-ink'

    case 'APPROVED':
      return 'bg-mint text-ink'

    case 'DECLINED':
      return 'bg-rose-soft text-ink'

    default:
      return 'bg-paper-2 text-ink-2'
  }
}

function isActiveFormalRequest(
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

function isAwaitingDeanshipDecision(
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

export default function EventCancellationPanel({
  accessToken,
  eventId,
  onChanged,
}: Props) {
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

  async function submitRequest() {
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

    const confirmed = window.confirm(
      primary
        ? 'Submit a formal cancellation request to Deanship? The event will remain published until Deanship approves cancellation.'
        : 'Submit a recommendation to cancel this event?',
    )

    if (!confirmed) return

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

    const confirmed = window.confirm(
      decision === 'FORWARD'
        ? 'Forward this cancellation recommendation to Deanship?'
        : 'Decline this recommendation? Deanship retains its independent cancellation authority.',
    )

    if (!confirmed) return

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

    const confirmed = window.confirm(
      decision === 'APPROVE'
        ? `Officially cancel "${data.event.title}"?\n\n` +
          'Active participation will be cancelled, ' +
          'invitations revoked, and applicable refunds ' +
          'will enter the settlement workflow.\n\n' +
          'This action cannot be undone.'
        : 'Decline this cancellation request? The event will remain published.',
    )

    if (!confirmed) return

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

  async function submitDirectCancellation() {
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

    const confirmed = window.confirm(
      `Directly cancel "${data.event.title}"?\n\n` +
      'This does not require an organizer request. ' +
      'Active participation will be cancelled, ' +
      'invitations revoked, and applicable refunds ' +
      'will require settlement.\n\n' +
      'This action cannot be undone.',
    )

    if (!confirmed) return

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

  return (
    <Panel
      title="Event cancellation"
      className="mt-6"
    >
      {success && (
        <p
          role="status"
          className="mb-4 rounded-2xl bg-mint/40 p-4 text-sm"
        >
          {success}
        </p>
      )}

      {(error || actionError) && (
        <p
          role="alert"
          className="mb-4 rounded-2xl bg-rose-soft p-4 text-sm"
        >
          {actionError || error}
        </p>
      )}

      {loading && (
        <p
          role="status"
          className="text-sm text-ink-2"
        >
          Loading cancellation requests…
        </p>
      )}

      {data && (
        <>
          {cancelled ? (
            <div className="rounded-2xl bg-rose-soft/50 p-4">
              <p className="font-semibold">
                This event has been cancelled.
              </p>

              <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                {data.event.cancellationReason ||
                  'No reason available.'}
              </p>

              <p className="mt-2 text-sm text-ink-2">
                Cancelled on{' '}
                {formatDate(data.event.cancelledAt)}
              </p>

              <p className="mt-2 text-sm">
                Participation has been cancelled.
                Applicable payments must be
                settled through the refunds workflow.
              </p>
            </div>
          ) : (
            <p className="text-sm text-ink-2">
              {deanship
                ? 'You may review cancellation requests or independently cancel this event. Official cancellation initiates the applicable participation and refund settlement workflows.'
                : primary
                  ? 'Only Deanship can officially cancel this event. Submitting a request does not cancel the event or automatically refund participants.'
                  : 'You may recommend cancellation. Deanship retains the final cancellation authority.'}
            </p>
          )}

          {canRequest && (
            <form
              className="mt-5 space-y-3"
              onSubmit={event => {
                event.preventDefault()
                void submitRequest()
              }}
            >
              <Field
                label={
                  primary
                    ? 'Reason for cancellation'
                    : 'Reason for recommendation'
                }
                hint={`${reason.length}/1000 characters`}
              >
                <textarea
                  className={`${inputCls} min-h-28 resize-y`}
                  value={reason}
                  maxLength={1000}
                  required
                  disabled={busy}
                  onChange={event =>
                    setReason(event.target.value)
                  }
                  placeholder="Explain why the event should be cancelled."
                />
              </Field>

              <Btn
                type="submit"
                v="rose"
                disabled={
                  busy || !reason.trim()
                }
              >
                {busy
                  ? 'Submitting…'
                  : primary
                    ? 'Request cancellation'
                    : 'Recommend cancellation'}
              </Btn>
            </form>
          )}

          {!cancelled &&
            data.permissions.canRequestCancellation &&
            !canRequest && (
              <p className="mt-4 rounded-2xl bg-butter/40 p-4 text-sm">
                A cancellation workflow is
                already active.
              </p>
            )}

          {!cancelled &&
            !deanship &&
            !data.permissions.canRequestCancellation &&
            (
              <p className="mt-3 text-sm text-ink-2">
                New cancellation requests are
                unavailable.
              </p>
            )}

          {canCancelDirectly && (
            <form
              className="mt-5 space-y-4 rounded-2xl border border-rose/30 bg-rose-soft/20 p-4"
              onSubmit={event => {
                event.preventDefault()
                void submitDirectCancellation()
              }}
            >
              <h3 className="font-semibold text-rose">
                Direct event cancellation
              </h3>

              <p className="text-sm text-ink-2">
                Deanship may cancel this event without
                an organizer request. This action cannot
                be undone.
              </p>

              <Field
                label="Official cancellation reason"
                hint={`${directReason.length}/1000 characters`}
              >
                <textarea
                  className={`${inputCls} min-h-28 resize-y`}
                  value={directReason}
                  maxLength={1000}
                  required
                  disabled={busy}
                  onChange={event =>
                    setDirectReason(event.target.value)
                  }
                  placeholder="Explain the official cancellation reason."
                />
              </Field>

              <Btn
                type="submit"
                v="rose"
                disabled={
                  busy ||
                  !directReason.trim()
                }
              >
                {busy
                  ? 'Processing…'
                  : 'Cancel event directly'}
              </Btn>
            </form>
          )}

          <h3 className="mb-3 mt-6 font-semibold">
            Cancellation request history
          </h3>

          {data.items.length === 0 && (
            <p className="text-sm text-ink-2">
              No cancellation requests recorded.
            </p>
          )}

          <div className="space-y-3">
            {data.items.map(request => {
              const canDecide =
                data.permissions.canDecideRecommendation &&
                request.kind === 'RECOMMENDATION' &&
                request.status === 'REQUESTED' &&
                !error &&
                !loading

              const canDeanshipDecide =
                deanship &&
                data.permissions.canDecideCancellation &&
                isAwaitingDeanshipDecision(request) &&
                !error &&
                !loading

              return (
                <article
                  key={request.id}
                  className="rounded-2xl border border-ink/10 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {request.kind === 'FORMAL'
                        ? 'Formal request'
                        : 'Cancellation recommendation'}
                    </p>

                    <Chip
                      className={statusTone(request)}
                    >
                      {statusLabel(request)}
                    </Chip>
                  </div>

                  <p className="mt-2 text-xs text-ink-2">
                    Submitted{' '}
                    {formatDate(request.createdAt)}
                  </p>

                  <p className="mt-3 whitespace-pre-wrap break-words text-sm">
                    {request.reason}
                  </p>

                  {request.organizerDecisionAt && (
                    <div className="mt-3 rounded-xl bg-paper-2 p-3 text-sm">
                      <p className="font-semibold">
                        Organizer decision
                      </p>

                      <p className="text-xs text-ink-2">
                        {formatDate(
                          request.organizerDecisionAt,
                        )}
                      </p>

                      {request.organizerDecisionNote && (
                        <p className="mt-2 whitespace-pre-wrap break-words">
                          {request.organizerDecisionNote}
                        </p>
                      )}
                    </div>
                  )}

                  {request.deanshipDecisionAt && (
                    <div className="mt-3 rounded-xl bg-paper-2 p-3 text-sm">
                      <p className="font-semibold">
                        Deanship decision
                      </p>

                      <p className="text-xs text-ink-2">
                        {formatDate(
                          request.deanshipDecisionAt,
                        )}
                      </p>

                      {request.deanshipDecisionNote && (
                        <p className="mt-2 whitespace-pre-wrap break-words">
                          {request.deanshipDecisionNote}
                        </p>
                      )}
                    </div>
                  )}

                  {request.status === 'DECLINED' &&
                    request.organizerDecisionAt &&
                    !request.deanshipDecisionAt && (
                      <p className="mt-3 text-sm text-ink-2">
                        Deanship may still review
                        this recommendation.
                      </p>
                    )}

                  {canDecide && (
                    <div className="mt-4 space-y-3">
                      <Field label="Decision note (optional)">
                        <textarea
                          className={`${inputCls} min-h-20 resize-y`}
                          value={
                            decisionNotes[request.id] ??
                            ''
                          }
                          maxLength={1000}
                          disabled={busy}
                          onChange={event => {
                            const value =
                              event.target.value

                            setDecisionNotes(previous => ({
                              ...previous,
                              [request.id]: value,
                            }))
                          }}
                        />
                      </Field>

                      <div className="flex flex-wrap gap-2">
                        <Btn
                          size="sm"
                          disabled={
                            busy ||
                            visibleActiveRequest
                          }
                          onClick={() =>
                            void decideRecommendation(
                              request,
                              'FORWARD',
                            )
                          }
                        >
                          Forward to Deanship
                        </Btn>

                        <Btn
                          size="sm"
                          v="ghost"
                          disabled={busy}
                          onClick={() =>
                            void decideRecommendation(
                              request,
                              'DECLINE',
                            )
                          }
                        >
                          Decline
                        </Btn>
                      </div>
                    </div>
                  )}
                  {canDeanshipDecide && (
                    <div className="mt-4 space-y-3 border-t border-ink/10 pt-4">
                      <p className="font-semibold text-sm">
                        Deanship decision
                      </p>

                      <Field
                        label="Decision note (optional)"
                      >
                        <textarea
                          className={`${inputCls} min-h-20 resize-y`}
                          value={
                            decisionNotes[request.id] ?? ''
                          }
                          maxLength={1000}
                          disabled={busy}
                          onChange={event => {
                            const value = event.target.value

                            setDecisionNotes(previous => ({
                              ...previous,
                              [request.id]: value,
                            }))
                          }}
                        />
                      </Field>

                      <div className="flex flex-wrap gap-2">
                        <Btn
                          size="sm"
                          v="rose"
                          disabled={busy}
                          onClick={() =>
                            void decideAsDeanship(
                              request,
                              'APPROVE',
                            )
                          }
                        >
                          Approve cancellation
                        </Btn>

                        <Btn
                          size="sm"
                          v="ghost"
                          disabled={busy}
                          onClick={() =>
                            void decideAsDeanship(
                              request,
                              'DECLINE',
                            )
                          }
                        >
                          Decline request
                        </Btn>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-2">
              Page {page} of {maxPage}
            </p>

            <div className="flex gap-2">
              <Btn
                size="sm"
                v="ghost"
                disabled={
                  busy || page <= 1
                }
                onClick={() =>
                  setPage(n => Math.max(1, n - 1))
                }
              >
                Previous
              </Btn>

              <Btn
                size="sm"
                v="ghost"
                disabled={
                  busy || page >= maxPage
                }
                onClick={() =>
                  setPage(n => n + 1)
                }
              >
                Next
              </Btn>
            </div>
          </div>
        </>
      )}

      <Btn
        v="ghost"
        size="sm"
        className="mt-4"
        disabled={busy || loading}
        onClick={refresh}
      >
        Refresh cancellation requests
      </Btn>
    </Panel>
  )
}