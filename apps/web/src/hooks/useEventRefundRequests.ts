import { useCallback, useEffect, useMemo, useState } from 'react'
import { getEventRefunds, getEventWithdrawals } from '../api/events'
import type { EventRefund } from '../api/eventPayments.types'
import type { EventWithdrawalListItem } from '../api/eventWithdrawals.types'
import { useEventAdminResource } from './useEventAdminResource'

export type RefundRequestState =
  | 'ASKING'
  | 'CASH_TO_RETURN'
  | 'TRANSFER_FAILED'
  | 'TRANSFER_NOT_SENT'
  | 'ON_ITS_WAY'
  | 'REFUNDED'
  | 'DECLINED'
  | 'CLOSED'

/** One student's refund, joining their request with the money going back. */
export type RefundRequest = {
  key: string
  state: RefundRequestState
  student: { fullName: string; universityId: string } | null
  amount: string
  requestedAt: string
  withdrawal: EventWithdrawalListItem | null
  refund: EventRefund | null
}

const NEEDS_ACTION: RefundRequestState[] = [
  'ASKING', 'CASH_TO_RETURN', 'TRANSFER_FAILED', 'TRANSFER_NOT_SENT',
]

export const needsAction = (request: RefundRequest) =>
  NEEDS_ACTION.includes(request.state)

async function readAll<T>(
  read: (page: number) => Promise<{ total: number; items: T[] }>,
): Promise<T[]> {
  const items: T[] = []
  for (let page = 1; ; page += 1) {
    const result = await read(page)
    items.push(...result.items)
    if (result.items.length === 0 || items.length >= result.total) return items
  }
}

export function canDecideWithdrawal(request: EventWithdrawalListItem, now: number) {
  return (
    request.kind === 'VOLUNTARY' &&
    request.status === 'REQUESTED' &&
    request.generation === request.registration.generation &&
    request.registration.status === 'CONFIRMED' &&
    request.registration.paymentStatus === 'PAID' &&
    Date.parse(request.deadlineAt) > now
  )
}

function refundState(refund: EventRefund): RefundRequestState {
  switch (refund.status) {
    case 'COMPLETED':
      return 'REFUNDED'
    case 'PROCESSING':
      return 'ON_ITS_WAY'
    case 'EXPIRED':
      return 'CLOSED'
    case 'FAILED':
      return refund.method === 'ONLINE' ? 'TRANSFER_FAILED' : 'CASH_TO_RETURN'
    case 'REQUIRED':
      return refund.method === 'ONLINE' ? 'TRANSFER_NOT_SENT' : 'CASH_TO_RETURN'
  }
}

export function joinRequests(
  withdrawals: EventWithdrawalListItem[],
  refunds: EventRefund[],
  now: number,
): RefundRequest[] {
  const used = new Set<string>()
  const rows: RefundRequest[] = withdrawals.map(withdrawal => {
    const refund = refunds
      .filter(item => item.withdrawalRequestId === withdrawal.id)
      .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))[0] ?? null
    if (refund) used.add(refund.id)
    return {
      key: withdrawal.id,
      state: refund
        ? refundState(refund)
        : canDecideWithdrawal(withdrawal, now)
          ? 'ASKING'
          : withdrawal.status === 'DECLINED' ? 'DECLINED' : 'CLOSED',
      student: withdrawal.registration.account.universityStudent,
      amount: refund?.amount ?? withdrawal.registration.amountDue,
      requestedAt: withdrawal.requestedAt,
      withdrawal,
      refund,
    }
  })
  for (const refund of refunds) {
    if (used.has(refund.id)) continue
    rows.push({
      key: refund.id,
      state: refundState(refund),
      student: refund.student,
      amount: refund.amount,
      requestedAt: refund.requestedAt,
      withdrawal: null,
      refund,
    })
  }
  // Work first, oldest request at the top. Settled refunds follow, newest first.
  return rows.sort((a, b) => {
    const urgent = Number(needsAction(b)) - Number(needsAction(a))
    if (urgent) return urgent
    const age = Date.parse(a.requestedAt) - Date.parse(b.requestedAt)
    return needsAction(a) ? age : -age
  })
}

export async function loadRefundRequests(
  accessToken: string,
  eventId: string,
  signal: AbortSignal,
) {
  const [withdrawals, refunds] = await Promise.all([
    readAll(async page => {
      const result = await getEventWithdrawals(
        accessToken, eventId, { page, limit: 100 }, signal,
      )
      return { total: result.total, items: result.withdrawals }
    }),
    readAll(async page => {
      const result = await getEventRefunds(
        accessToken, eventId, { page, limit: 100 }, signal,
      )
      return { total: result.total, items: result.refunds }
    }),
  ])
  return { withdrawals, refunds }
}

export function useEventRefundRequests(
  accessToken: string,
  eventId: string,
  enabled: boolean,
  refreshVersion: number,
) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [enabled])

  const load = useCallback(
    (signal: AbortSignal) => loadRefundRequests(accessToken, eventId, signal),
    [accessToken, eventId],
  )
  const resource = useEventAdminResource(
    JSON.stringify([accessToken, eventId, refreshVersion, 'refund-requests']),
    load,
    { enabled },
  )

  // Keep the list on screen while it reloads after a decision.
  const [kept, setKept] = useState(resource.data)
  if (resource.data && resource.data !== kept) setKept(resource.data)
  const shown = resource.data ?? (enabled && !resource.error ? kept : null)

  const requests = useMemo(
    () => shown ? joinRequests(shown.withdrawals, shown.refunds, now) : [],
    [shown, now],
  )
  return {
    requests,
    pendingCount: requests.filter(needsAction).length,
    loading: resource.loading,
    error: resource.error,
    refresh: resource.refresh,
  }
}
