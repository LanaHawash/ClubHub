import {
  useCallback,
  useRef,
  useState,
} from 'react'

import {
  getPendingEventCashPayments,
  confirmEventCashPayment,
} from '../api/events'

import type {
  PendingEventCashPayment,
} from '../api/eventPayments.types.ts'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import {
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import { Btn, Panel } from './EventAdminUI'

type Props = {
  accessToken: string
  eventId: string
  onChanged: () => void
}

export default function EventCashPaymentsPanel({
  accessToken,
  eventId,
  onChanged,
}: Props) {
  const [selected, setSelected] =
    useState<PendingEventCashPayment | null>(null)

  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')

  const lock = useRef(false)

  const load = useCallback(
    (signal: AbortSignal) =>
      getPendingEventCashPayments(
        accessToken,
        eventId,
        signal,
      ),
    [accessToken, eventId],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([accessToken, eventId]),
    load,
  )

  async function confirmCash() {
    if (!selected || !acknowledged || lock.current || error) {
      return
    }

    lock.current = true
    setBusy(true)
    setActionError('')
    setMessage('')

    try {
      const latest =
        await getPendingEventCashPayments(
          accessToken,
          eventId,
        )

      const payment = latest.payments.find(
        item =>
          item.paymentId === selected.paymentId &&
          item.generation === selected.generation,
      )

      if (
        !payment ||
        !payment.collectable ||
        payment.amount !== selected.amount ||
        payment.currency !== selected.currency
      ) {
        throw new Error(
          'This payment is no longer collectable. If cash has already been received, reconcile it with the student before continuing.',
        )
      }

      const result = await confirmEventCashPayment(
        accessToken,
        eventId,
        payment.paymentId,
        true,
      )

      if (result.refundRequired) {
        setMessage(
          'Payment recorded, but a refund is required. Review the refunds section.',
        )
      } else if (
        result.registrationStatus === 'CONFIRMED' &&
        result.paymentStatus === 'PAID'
      ) {
        setMessage(
          'Cash payment confirmed. Attendee registration is confirmed.',
        )
      } else {
        setMessage(
          'Payment request processed. Review the updated registration status.',
        )
      }
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to confirm cash payment.',
      )
    } finally {
      setSelected(null)
      setAcknowledged(false)
      refresh()
      onChanged()

      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Panel className="mt-6" title="Cash payments">
      <p className="mb-4 text-sm text-ink-2">
        Confirm cash only after actually receiving it.
        Pending payments do not reserve attendee seats.
      </p>

      {loading && <p role="status">Loading cash payments…</p>}

      {error && (
        <p role="alert" className="text-rose">{error}</p>
      )}

      {data && !error && (
        <div className="space-y-3">
          <p className="text-sm font-semibold">
            {data.total} cash payment records
            {' · '}
            {data.remainingSeats ?? 'Unlimited'} seats left
          </p>

          {data.payments.length === 0 && (
            <p className="text-sm text-ink-2">
              No pending cash payments.
            </p>
          )}

          {data.payments.map(payment => (
            <article
              key={payment.paymentId}
              className="rounded-xl border border-ink/10 p-4"
            >
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {payment.student?.fullName ?? 'Student unavailable'}
                  </p>

                  <p className="text-xs text-ink-2">
                    {payment.student?.universityId}
                  </p>
                </div>

                <p className="font-semibold">
                  {formatEventFee(payment.amount)}
                </p>
              </div>

              <p className="mt-2 text-sm">
                Deadline: {formatStudentEventDate(payment.paymentDeadlineAt)}
              </p>

              {!payment.collectable && (
                <p className="mt-2 text-sm text-rose">
                  Do not collect payment.
                  {' '}
                  {payment.blockingReason?.replaceAll('_', ' ')}
                </p>
              )}

              <Btn
                size="sm"
                className="mt-3"
                disabled={!payment.collectable || busy}
                onClick={() => {
                  setSelected(payment)
                  setAcknowledged(false)
                  setActionError('')
                  setMessage('')
                }}
              >
                Confirm cash received
              </Btn>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <div className="mt-4 space-y-3 rounded-xl bg-butter/40 p-4">
          <p className="font-semibold">
            Confirm receipt of {formatEventFee(selected.amount)}
            {' from '}
            {selected.student?.fullName ?? 'this student'}?
          </p>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={acknowledged}
              disabled={busy}
              onChange={event =>
                setAcknowledged(event.target.checked)
              }
            />

            I confirm that the cash has actually been received.
          </label>

          <div className="flex gap-2">
            <Btn
              disabled={!acknowledged || busy || !!error}
              onClick={() => void confirmCash()}
            >
              {busy ? 'Confirming…' : 'Confirm payment'}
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
        <p role="alert" className="mt-3 rounded-xl bg-rose-soft p-3">
          {actionError}
          {' '}Check the current payment status before repeating the action.
        </p>
      )}

      <Btn
        size="sm"
        v="ghost"
        className="mt-4"
        disabled={busy}
        onClick={refresh}
      >
        Refresh payments
      </Btn>
    </Panel>
  )
}