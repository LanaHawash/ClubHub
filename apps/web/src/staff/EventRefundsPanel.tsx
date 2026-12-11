import {
  useCallback,
  useRef,
  useState,
} from 'react'

import {
  getEventRefunds,
  confirmEventCashRefund,
  retryEventOnlineRefund,
} from '../api/events'

import type {
  EventRefund,
  EventRefundStatus,
} from '../api/eventPayments.types.ts'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  eventRefundStatusLabel,
} from '../utils/eventPaymentPresentation'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import {
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import { Btn, Panel } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  eventId: string
  refreshVersion: number
  onChanged: () => void
}

export default function EventRefundsPanel({
  accessToken,
  eventId,
  refreshVersion,
  onChanged,
}: Props) {
  const [page, setPage] = useState(1)

  const [status, setStatus] =
    useState<EventRefundStatus | ''>('')

  const [selected, setSelected] =
    useState<EventRefund | null>(null)

  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')

  const lock = useRef(false)

  const load = useCallback(
    (signal: AbortSignal) =>
      getEventRefunds(
        accessToken,
        eventId,
        {
          page,
          limit: 20,
          status: status || undefined,
        },
        signal,
      ),
    [accessToken, eventId, page, status],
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
      status,
      refreshVersion,
    ]),
    load,
  )

  async function settleRefund() {
    if (!selected || lock.current || error || !acknowledged) {
      return
    }

    lock.current = true
    setBusy(true)
    setMessage('')
    setActionError('')

    try {
      if (selected.method === 'IN_PERSON') {
        const latest = await getEventRefunds(
          accessToken,
          eventId,
          {
            page,
            limit: 20,
            status: status || undefined,
          },
        )

        const current = latest.refunds.find(
          refund => refund.id === selected.id,
        )

        if (
          !current ||
          !current.canConfirmCash ||
          current.amount !== selected.amount ||
          current.generation !== selected.generation
        ) {
          throw new Error(
            'Refund eligibility changed. Reconcile any actual cash repayment before proceeding.',
          )
        }

        const response = await confirmEventCashRefund(
          accessToken,
          eventId,
          selected.id,
          true,
        )

        setMessage(
          eventRefundStatusLabel(response.refundStatus),
        )
      } else {
        const response = await retryEventOnlineRefund(
          accessToken,
          eventId,
          selected.id,
        )

        setMessage(
          eventRefundStatusLabel(response.status),
        )
      }
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to process refund.',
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

  const totalPages = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / 20),
  )

  return (
    <Panel className="mt-6" title="Event refunds">
      <select
        className={inputCls + ' mb-4'}
        aria-label="Refund status"
        disabled={busy}
        value={status}
        onChange={event => {
          setStatus(
            event.target.value as EventRefundStatus | '',
          )
          setPage(1)
          setSelected(null)
        }}
      >
        <option value="">All refunds</option>
        <option value="REQUIRED">Required</option>
        <option value="PROCESSING">Processing</option>
        <option value="COMPLETED">Completed</option>
        <option value="FAILED">Failed</option>
        <option value="EXPIRED">Expired</option>
      </select>

      {loading && <p role="status">Loading refunds…</p>}

      {error && (
        <p role="alert" className="text-rose">{error}</p>
      )}

      {data && !error && (
        <div className="space-y-3">
          {data.refunds.length === 0 && (
            <p className="text-sm text-ink-2">
              No matching refunds.
            </p>
          )}

          {data.refunds.map(refund => {
            const canInitiateOnline =
              refund.method === 'ONLINE' &&
              (
                refund.status === 'REQUIRED' ||
                refund.status === 'FAILED'
              )

            return (
              <article
                key={refund.id}
                className="rounded-xl border border-ink/10 p-4"
              >
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {refund.student?.fullName ?? 'Student unavailable'}
                    </p>

                    <p className="text-xs text-ink-2">
                      {refund.student?.universityId}
                    </p>
                  </div>

                  <p className="font-semibold">
                    {formatEventFee(refund.amount)}
                  </p>
                </div>

                <p className="mt-2 font-semibold">
                  {eventRefundStatusLabel(refund.status)}
                </p>

                <p className="text-sm">
                  {refund.method === 'ONLINE' ? 'Online' : 'Cash'}
                  {' · '}
                  {refund.reason.replaceAll('_', ' ')}
                </p>

                <p className="mt-1 text-sm">
                  Generation: {refund.generation}
                </p>

                <p className="mt-1 text-sm">
                  Requested: {formatStudentEventDate(refund.requestedAt)}
                </p>

                {refund.deadlineAt && (
                  <p className="text-sm">
                    Recorded withdrawal deadline:
                    {' '}
                    {formatStudentEventDate(refund.deadlineAt)}
                  </p>
                )}

                {refund.completedAt && (
                  <p className="mt-1 text-sm">
                    Completed: {formatStudentEventDate(refund.completedAt)}
                  </p>
                )}

                {refund.status === 'PROCESSING' && (
                  <p className="mt-2 text-sm text-ink-2">
                    Awaiting settlement. Do not submit another refund.
                  </p>
                )}

                {(refund.canConfirmCash || canInitiateOnline) && (
                  <Btn
                    size="sm"
                    className="mt-3"
                    disabled={busy}
                    onClick={() => {
                      setSelected(refund)
                      setAcknowledged(false)
                      setMessage('')
                      setActionError('')
                    }}
                  >
                    {refund.canConfirmCash
                      ? 'Confirm cash repayment'
                      : refund.status === 'FAILED'
                        ? 'Retry online refund'
                        : 'Initiate online refund'}
                  </Btn>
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
            Refund {formatEventFee(selected.amount)}
            {' to '}
            {selected.student?.fullName ?? 'this student'}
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

            {selected.method === 'IN_PERSON'
              ? 'I confirm that the cash has actually been returned to the student.'
              : 'I confirm initiation of this simulated online refund.'}
          </label>

          <div className="flex gap-2">
            <Btn
              disabled={!acknowledged || busy || !!error}
              onClick={() => void settleRefund()}
            >
              {busy ? 'Submitting…' : 'Confirm refund'}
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
          {' '}Review the updated refund status before retrying.
        </p>
      )}

      <Btn
        size="sm"
        v="ghost"
        className="mt-4"
        disabled={busy}
        onClick={refresh}
      >
        Refresh refunds
      </Btn>
    </Panel>
  )
}