import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getEventWithdrawals,
  decideEventWithdrawal,
} from '../api/events'

import type {
  EventWithdrawalDecision,
  EventWithdrawalListItem,
} from '../api/eventWithdrawals.types.ts'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  eventWithdrawalLabel,
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import { Btn, Panel } from './EventAdminUI'

type Props = {
  accessToken: string
  eventId: string
  onChanged: () => void
}

export default function EventWithdrawalsPanel({
  accessToken,
  eventId,
  onChanged,
}: Props) {
  const [page, setPage] = useState(1)

  const [now, setNow] = useState(() => Date.now())

useEffect(() => {
  const timer = window.setInterval(() => {
    setNow(Date.now())
  }, 1000)

  return () => window.clearInterval(timer)
}, [])

  const [selected, setSelected] = useState<{
    request: EventWithdrawalListItem
    decision: EventWithdrawalDecision
  } | null>(null)

  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')

  const lock = useRef(false)

  const load = useCallback(
    (signal: AbortSignal) =>
      getEventWithdrawals(
        accessToken,
        eventId,
        { page, limit: 20 },
        signal,
      ),
    [accessToken, eventId, page],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([accessToken, eventId, page]),
    load,
  )

  async function decide() {
    if (!selected || lock.current || error) return

    lock.current = true
    setBusy(true)
    setActionError('')
    setMessage('')

    try {
      const response = await decideEventWithdrawal(
        accessToken,
        eventId,
        selected.request.id,
        selected.decision,
        note.trim() || undefined,
      )

      if (response.withdrawal.status === 'APPROVED') {
        setMessage(
          response.onlineRefundInitiation?.retryRequired
            ? 'Withdrawal approved. Online refund requires attention.'
            : 'Withdrawal approved. Review the refund status. Approval alone does not release the attendee seat.',
        )
      } else {
        setMessage(
          'Withdrawal decision recorded: ' +
          eventWithdrawalLabel(response.withdrawal.status),
        )
      }
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to decide withdrawal.',
      )
    } finally {
      setSelected(null)
      setNote('')
      refresh()
      onChanged()

      lock.current = false
      setBusy(false)
    }
  }

  const totalPages = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / 20),
  )

  return (
    <Panel className="mt-6" title="Withdrawal requests">
      {loading && <p role="status">Loading withdrawals…</p>}

      {error && (
        <p role="alert" className="text-rose">{error}</p>
      )}

      {data && !error && (
        <div className="space-y-3">
          {data.withdrawals.length === 0 && (
            <p className="text-sm text-ink-2">
              No withdrawal requests.
            </p>
          )}

          {data.withdrawals.map(request => {
            const student =
              request.registration.account.universityStudent

            const canDecide =
              request.kind === 'VOLUNTARY' &&
              request.status === 'REQUESTED' &&
              request.generation === request.registration.generation &&
              request.registration.status === 'CONFIRMED' &&
              request.registration.paymentStatus === 'PAID' &&
             Date.parse(request.deadlineAt) > now

            return (
              <article
                key={request.id}
                className="rounded-xl border border-ink/10 p-4"
              >
                <p className="font-semibold">
                  {student?.fullName ?? 'Student unavailable'}
                </p>

                <p className="text-xs text-ink-2">
                  {student?.universityId}
                </p>

                <p className="mt-2 text-sm">
                  {request.kind === 'MATERIAL_CHANGE'
                    ? 'Material-change entitlement'
                    : 'Voluntary withdrawal'}
                </p>

                <p className="mt-1 font-semibold">
                  {eventWithdrawalLabel(request.status)}
                </p>

                <p className="mt-2 text-sm">
                  Registration amount:
                  {' '}
                  {formatEventFee(request.registration.amountDue)}
                </p>

                <p className="text-sm">
                  Deadline: {formatStudentEventDate(request.deadlineAt)}
                </p>

                {request.reason && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    Reason: {request.reason}
                  </p>
                )}

                {request.decisionNote && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    Decision note: {request.decisionNote}
                  </p>
                )}

                {request.refunds.map(refund => (
                  <p key={refund.id} className="mt-2 text-sm">
                    Refund: {formatEventFee(refund.amount)}
                    {' · '}
                    {refund.status.replaceAll('_', ' ')}
                  </p>
                ))}

                {canDecide && (
                  <div className="mt-3 flex gap-2">
                    {(['APPROVE', 'DECLINE'] as const).map(decision => (
                      <Btn
                        key={decision}
                        size="sm"
                        v={decision === 'APPROVE' ? 'ink' : 'ghost'}
                        disabled={busy}
                        onClick={() => {
                          setSelected({ request, decision })
                          setNote('')
                          setMessage('')
                          setActionError('')
                        }}
                      >
                        {decision === 'APPROVE' ? 'Approve' : 'Decline'}
                      </Btn>
                    ))}
                  </div>
                )}
              </article>
            )
          })}

          <div className="flex items-center justify-between">
            <p className="text-sm">
              Page {page} of {totalPages}
            </p>

            <div className="flex gap-2">
              <Btn
                size="sm"
                v="ghost"
                disabled={page <= 1 || busy}
                onClick={() => {
                  setSelected(null)
                  setPage(n => n - 1)
                }}
              >
                Previous
              </Btn>

              <Btn
                size="sm"
                v="ghost"
                disabled={page >= totalPages || busy}
                onClick={() => {
                  setSelected(null)
                  setPage(n => n + 1)
                }}
              >
                Next
              </Btn>
            </div>
          </div>
        </div>
      )}

      {selected && (
        <div className="mt-4 space-y-3 rounded-xl bg-butter/40 p-4">
          <p className="font-semibold">
            {selected.decision === 'APPROVE'
              ? 'Approve this withdrawal?'
              : 'Decline this withdrawal?'}
          </p>

          <p className="text-sm">
            {selected.decision === 'APPROVE'
              ? 'Approval creates a refund obligation. The paid attendee retains their seat until repayment is completed.'
              : 'The student remains registered for the event.'}
          </p>

          <label className="block text-sm">
            Optional decision note

            <textarea
              value={note}
              maxLength={1000}
              disabled={busy}
              onChange={event => setNote(event.target.value)}
              className="mt-2 w-full rounded-xl border border-ink/20 bg-card p-3"
              rows={3}
            />
          </label>

          <div className="flex gap-2">
            <Btn
              disabled={busy || !!error}
              onClick={() => void decide()}
            >
              {busy ? 'Submitting…' : 'Confirm decision'}
            </Btn>

            <Btn
              v="ghost"
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Cancel
            </Btn>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="mt-3 rounded-xl bg-mint/40 p-3">
          {message}
        </p>
      )}

      {actionError && (
        <p role="alert" className="mt-3 text-rose">
          {actionError}
        </p>
      )}

      <Btn
        size="sm"
        v="ghost"
        className="mt-4"
        disabled={busy}
        onClick={refresh}
      >
        Refresh withdrawals
      </Btn>
    </Panel>
  )
}