import { useRef, useState } from 'react'
import {
  confirmEventCashRefund,
  decideEventWithdrawal,
  getEventRefunds,
  retryEventOnlineRefund,
} from '../api/events'
import type { EventRefundReason } from '../api/eventPayments.types'
import {
  needsAction,
  type RefundRequest,
  type RefundRequestState,
  type useEventRefundRequests,
} from '../hooks/useEventRefundRequests'
import type { PhotoLookup } from '../hooks/useMemberPhotos'
import { adminInput, amountText, formatAdminDate } from '../utils/clubAdminFormat'
import { eventRefundStatusLabel } from '../utils/eventPaymentPresentation'
import { eventWithdrawalLabel } from '../utils/studentEventPresentation'
import { cx } from '../utils/uiStyles'
import { ConfirmRow, PersonPhoto, Pill, SoftBlock } from './ClubAdminUI'
import { Chip } from './EventAdminUI'

type Action = 'APPROVE' | 'DECLINE' | 'CASH' | 'ONLINE'

type Props = {
  accessToken: string
  eventId: string
  resource: ReturnType<typeof useEventRefundRequests>
  photoOf: PhotoLookup
  onChanged: () => void
}

const REASONS: Record<EventRefundReason, string> = {
  VOLUNTARY: 'Cancelled their registration',
  EVENT_CANCELLED: 'The event was cancelled',
  CAPACITY: 'The event was already full',
  ORGANIZER_CONVERSION: 'Became an organizer',
  MATERIAL_CHANGE: 'The event details changed',
  LATE_CAPTURE: 'The payment arrived too late',
}

const TONES: Record<RefundRequestState, string> = {
  ASKING: 'bg-card text-ink',
  CASH_TO_RETURN: 'bg-butter text-ink',
  TRANSFER_FAILED: 'bg-rose-soft text-[#6e1630]',
  TRANSFER_NOT_SENT: 'bg-butter text-ink',
  ON_ITS_WAY: 'bg-mint text-[#16342a]',
  REFUNDED: 'bg-mint text-[#16342a]',
  DECLINED: 'bg-paper-2 text-ink-2',
  CLOSED: 'bg-paper-2 text-ink-2',
}

function stateLabel({ state, withdrawal, refund }: RefundRequest) {
  // Only a student's own request is "approved"; other refunds are owed anyway.
  const approved = (text: string) =>
    withdrawal?.kind === 'VOLUNTARY'
      ? `Approved, ${text}`
      : text[0].toUpperCase() + text.slice(1)
  switch (state) {
    case 'ASKING': return 'Asking for a refund'
    case 'CASH_TO_RETURN': return approved('cash to return')
    case 'TRANSFER_FAILED': return approved('transfer failed')
    case 'TRANSFER_NOT_SENT': return approved('transfer not sent yet')
    case 'ON_ITS_WAY': return approved('money on its way')
    case 'REFUNDED': return 'Refunded'
    case 'DECLINED': return 'Declined'
    case 'CLOSED':
      return refund
        ? eventRefundStatusLabel(refund.status)
        : withdrawal ? eventWithdrawalLabel(withdrawal.status) : 'Closed'
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="break-words text-[15px] font-semibold">{value}</dd>
    </div>
  )
}

export default function EventRefundRequests({
  accessToken, eventId, resource, photoOf, onChanged,
}: Props) {
  const { requests, pendingCount, loading, error, refresh } = resource
  const [selected, setSelected] = useState<{ key: string; action: Action } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const lock = useRef(false)

  function choose(key: string, action: Action) {
    setSelected({ key, action })
    setNote('')
    setMessage('')
    setFailure('')
  }

  async function settle(request: RefundRequest, action: Action): Promise<string> {
    const name = request.student?.fullName ?? 'The student'
    if (action === 'APPROVE' || action === 'DECLINE') {
      if (!request.withdrawal) throw new Error('This request is no longer available.')
      const result = await decideEventWithdrawal(
        accessToken, eventId, request.withdrawal.id, action, note.trim() || undefined,
      )
      if (result.withdrawal.status === 'DECLINED') {
        return `Declined. ${name} stays registered.`
      }
      if (result.withdrawal.status !== 'APPROVED') {
        return eventWithdrawalLabel(result.withdrawal.status)
      }
      return result.onlineRefundInitiation?.retryRequired
        ? 'Approved, but the online transfer did not go through. Try it again below.'
        : 'Approved. The list below shows what happens next.'
    }

    const refund = request.refund
    if (!refund) throw new Error('This refund is no longer available.')
    if (action === 'ONLINE') {
      const result = await retryEventOnlineRefund(accessToken, eventId, refund.id)
      return eventRefundStatusLabel(result.status)
    }

    // Look the refund up again, so cash is never confirmed against old details.
    let current
    for (let page = 1; !current; page += 1) {
      const latest = await getEventRefunds(accessToken, eventId, { page, limit: 100 })
      current = latest.refunds.find(item => item.id === refund.id)
      if (latest.refunds.length === 0 || page * latest.limit >= latest.total) break
    }
    if (
      !current?.canConfirmCash ||
      current.amount !== refund.amount ||
      current.generation !== refund.generation
    ) {
      throw new Error('This refund has changed. Check it again before returning any cash.')
    }
    const result = await confirmEventCashRefund(accessToken, eventId, refund.id, true)
    return result.refundStatus === 'COMPLETED'
      ? `${name} has been refunded.`
      : eventRefundStatusLabel(result.refundStatus)
  }

  async function confirm(request: RefundRequest, action: Action) {
    if (lock.current || error) return
    lock.current = true
    setBusy(true)
    setMessage('')
    setFailure('')
    try {
      setMessage(await settle(request, action))
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to update this refund.')
    } finally {
      setSelected(null)
      setNote('')
      refresh()
      onChanged()
      lock.current = false
      setBusy(false)
    }
  }

  if (error) {
    return (
      <div role="alert" className="mt-4 rounded-[26px] border border-rose/30 bg-card p-6">
        <p className="text-[#6e1630]">{error}</p>
        <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
      </div>
    )
  }
  if (requests.length === 0 && !message && !failure) return null

  const deadlines = requests
    .filter(request => request.state === 'ASKING')
    .flatMap(request => request.withdrawal ? [request.withdrawal.deadlineAt] : [])
    .sort((a, b) => Date.parse(a) - Date.parse(b))
  const disabled = busy || loading

  return (
    <SoftBlock
      className="mt-4"
      title="Refund requests"
      count={pendingCount}
      rows={requests.length}
      intro={deadlines.length > 0
        ? `Answer new requests before ${formatAdminDate(deadlines[0])}.`
        : pendingCount > 0 ? 'Settle these with the students below.' : 'Nothing left to settle.'}
      footer={(message || failure) && (
        <p
          role={failure ? 'alert' : 'status'}
          className={cx(
            'mb-3 mt-3 rounded-[18px] px-5 py-3.5 font-semibold',
            failure ? 'bg-rose-soft text-[#6e1630]' : 'bg-mint text-[#16342a]',
          )}
        >
          {failure || message}
        </p>
      )}
    >
      {requests.map(request => {
        const name = request.student?.fullName ?? 'Student unavailable'
        const amount = `${amountText(request.amount)} ILS`
        const method = request.refund
          ? request.refund.method === 'ONLINE' ? 'Online' : 'In cash'
          : null
        const reason = request.withdrawal?.reason ||
          (request.refund && request.refund.reason !== 'VOLUNTARY'
            ? REASONS[request.refund.reason]
            : request.withdrawal?.kind === 'MATERIAL_CHANGE' ? REASONS.MATERIAL_CHANGE : null)
        const action = selected?.key === request.key ? selected.action : null
        return (
          <li key={request.key} className="border-t border-[#e3b42f] py-[18px]">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex min-w-0 flex-[1_1_360px] items-center gap-4">
                <PersonPhoto
                  name={name}
                  photoUrl={photoOf(request.student?.universityId)}
                  seed={request.student?.universityId}
                  size={60}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <h3 className={cx('break-words text-[21px] font-bold leading-tight', needsAction(request) && 'text-rose')}>
                      {name}
                    </h3>
                    <Chip className={TONES[request.state]}>{stateLabel(request)}</Chip>
                  </div>
                  <dl className="mt-2.5 flex flex-wrap gap-x-8 gap-y-2">
                    <Fact label="Requested" value={formatAdminDate(request.requestedAt)} />
                    {method && <Fact label="Paid" value={method} />}
                    <Fact label="Refund" value={method ?? 'The way they paid'} />
                    {reason && <Fact label="Reason" value={reason} />}
                    {request.withdrawal?.decisionNote && (
                      <Fact label="Your note" value={request.withdrawal.decisionNote} />
                    )}
                  </dl>
                </div>
              </div>
              <p className="whitespace-nowrap font-display text-[32px] leading-none">
                {amountText(request.amount)} <span className="text-lg">ILS</span>
              </p>
              {request.state === 'ASKING' && (
                <div className="flex gap-2">
                  <Pill tone="ghost" disabled={disabled} aria-label={`Decline refund for ${name}`}
                    onClick={() => choose(request.key, 'DECLINE')}>Decline</Pill>
                  <Pill disabled={disabled} aria-label={`Approve refund for ${name}`}
                    onClick={() => choose(request.key, 'APPROVE')}>Approve refund</Pill>
                </div>
              )}
              {request.state === 'CASH_TO_RETURN' && request.refund?.canConfirmCash && (
                <Pill disabled={disabled} aria-label={`Cash returned to ${name}`}
                  onClick={() => choose(request.key, 'CASH')}>Cash returned</Pill>
              )}
              {(request.state === 'TRANSFER_FAILED' || request.state === 'TRANSFER_NOT_SENT') && (
                <Pill disabled={disabled}
                  aria-label={`${request.state === 'TRANSFER_FAILED' ? 'Try the refund again' : 'Send the refund'} for ${name}`}
                  onClick={() => choose(request.key, 'ONLINE')}>
                  {request.state === 'TRANSFER_FAILED' ? 'Try again' : 'Send refund'}
                </Pill>
              )}
            </div>
            {action && (
              <ConfirmRow
                busy={busy}
                question={
                  action === 'APPROVE'
                    ? `Approve? ${amount} goes back the way ${name} paid. Online refunds start by themselves; cash is returned by you.`
                    : action === 'DECLINE'
                      ? `Decline? ${name} stays registered.`
                      : action === 'CASH'
                        ? `Did ${name} receive the ${amount} in cash?`
                        : `Send ${amount} back to ${name} online?`
                }
                okLabel={
                  action === 'APPROVE' ? 'Yes, approve'
                    : action === 'DECLINE' ? 'Yes, decline'
                      : action === 'CASH' ? 'Yes, returned' : 'Yes, send it'
                }
                onBack={() => setSelected(null)}
                onOk={() => void confirm(request, action)}
              >
                {(action === 'APPROVE' || action === 'DECLINE') && (
                  <input
                    className={cx(adminInput, 'min-w-0 flex-[1_1_240px]')}
                    value={note}
                    maxLength={1000}
                    disabled={busy}
                    placeholder="Note to the student (optional)"
                    aria-label="Note to the student, optional"
                    onChange={event => setNote(event.target.value)}
                  />
                )}
              </ConfirmRow>
            )}
          </li>
        )
      })}
    </SoftBlock>
  )
}
