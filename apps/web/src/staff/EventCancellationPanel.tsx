import type {
  EventCancellationRequest,
} from '../api/eventCancellation.types'

import {
  isAwaitingDeanshipDecision,
  useEventCancellation,
} from '../hooks/useEventCancellation'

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

export default function EventCancellationPanel(props: Props) {
  const {
    page, setPage, maxPage,
    reason, setReason, directReason, setDirectReason,
    decisionNotes, setDecisionNotes,
    busy, loading, error, actionError, success,
    data, primary, deanship, cancelled,
    canRequest, canCancelDirectly, visibleActiveRequest,
    submitRequest, decideRecommendation, decideAsDeanship, submitDirectCancellation,
    refresh,
  } = useEventCancellation(props)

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