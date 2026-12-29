import { useCallback, useEffect, useRef, useState } from 'react'
import { confirmEventCashPayment, getPendingEventCashPayments } from '../api/events'
import type { PendingEventCashPayment } from '../api/eventPayments.types'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import type { PhotoLookup } from '../hooks/useMemberPhotos'
import { amountText, formatAdminDate, toAmount } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { ConfirmRow, PersonPhoto, Pill, SoftBlock, SoftRow } from './ClubAdminUI'

type Props = {
  accessToken: string
  eventId: string
  photoOf: PhotoLookup
  onChanged: () => void
  /** Tells the page how much cash is still to be collected. */
  onPending?: (count: number, amount: number) => void
}

/** Students who chose to pay for this event in cash. */
export default function EventCashPaymentsPanel({
  accessToken, eventId, photoOf, onChanged, onPending,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const lock = useRef(false)

  const load = useCallback(
    (signal: AbortSignal) => getPendingEventCashPayments(accessToken, eventId, signal),
    [accessToken, eventId],
  )
  const { data, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, eventId, 'cash-payments']),
    load,
  )
  // Keep the list on screen while it reloads after a payment.
  const [kept, setKept] = useState(data)
  if (data && data !== kept) setKept(data)
  const payments = (data ?? (error ? null : kept))?.payments ?? []
  const pending = payments.length
  const pendingAmount = payments.reduce((sum, payment) => sum + toAmount(payment.amount), 0)

  useEffect(() => {
    onPending?.(pending, pendingAmount)
  }, [onPending, pending, pendingAmount])

  async function confirm(payment: PendingEventCashPayment) {
    if (lock.current || error || !payment.collectable) return
    const name = payment.student?.fullName ?? 'The student'
    lock.current = true
    setBusy(true)
    setMessage('')
    setFailure('')
    try {
      const result = await confirmEventCashPayment(
        accessToken, eventId, payment.paymentId, true,
      )
      setMessage(
        result.refundRequired
          ? `Payment saved, but ${name} has to be refunded. Open the Money tab to settle it.`
          : result.registrationStatus === 'CONFIRMED' && result.paymentStatus === 'PAID'
            ? `${name} has paid and is registered.`
            : 'Payment saved. Check the registration below.',
      )
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to confirm this payment.')
    } finally {
      setSelectedId(null)
      refresh()
      onChanged()
      lock.current = false
      setBusy(false)
    }
  }

  if (error) {
    return (
      <div role="alert" className="mt-5 rounded-[26px] border border-rose/30 bg-card p-6">
        <p className="text-[#6e1630]">{error}</p>
        <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
      </div>
    )
  }
  if (payments.length === 0 && !message && !failure) return null

  return (
    <SoftBlock
      className="mt-5"
      title="Cash to collect"
      count={payments.length}
      rows={payments.length}
      intro={payments.length > 0
        ? 'These students get their seat once you confirm the cash.'
        : 'Nobody is waiting to pay in cash.'}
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
      {payments.map(payment => {
        const name = payment.student?.fullName ?? 'Student unavailable'
        return (
          <SoftRow key={payment.paymentId}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex min-w-0 flex-[1_1_220px] items-center gap-3">
                <PersonPhoto
                  name={name}
                  photoUrl={photoOf(payment.student?.universityId)}
                  seed={payment.student?.universityId}
                  size={48}
                />
                <div className="min-w-0">
                  <p className="break-words text-lg font-bold leading-snug text-rose">{name}</p>
                  <p className="text-sm">
                    {payment.student?.universityId}
                    {payment.paymentDeadlineAt &&
                      `, pay by ${formatAdminDate(payment.paymentDeadlineAt)}`}
                  </p>
                  {!payment.collectable && (
                    <p className="text-sm font-semibold text-[#6e1630]">
                      {payment.blockingReason === 'SELF_CONFIRMATION_FORBIDDEN'
                        ? 'You cannot confirm your own payment.'
                        : payment.blockingReason === 'PREVIOUS_REFUND_UNRESOLVED'
                          ? 'Do not collect yet. Settle their earlier refund first.'
                          : 'Do not collect this payment.'}
                    </p>
                  )}
                </div>
              </div>
              <strong className="text-[17px]">{amountText(payment.amount)} ILS</strong>
              <Pill
                disabled={!payment.collectable || busy || loading}
                aria-label={`Cash received from ${name}`}
                onClick={() => {
                  setSelectedId(payment.paymentId)
                  setMessage('')
                  setFailure('')
                }}
              >
                Cash received
              </Pill>
            </div>
            {selectedId === payment.paymentId && (
              <ConfirmRow
                busy={busy}
                question={`Did you receive ${amountText(payment.amount)} ILS in cash from ${name}?`}
                okLabel="Yes, received"
                onBack={() => setSelectedId(null)}
                onOk={() => void confirm(payment)}
              />
            )}
          </SoftRow>
        )
      })}
    </SoftBlock>
  )
}
