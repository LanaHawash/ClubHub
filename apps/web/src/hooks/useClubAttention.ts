import { useCallback, useMemo } from 'react'
import { getPendingEventCashPayments } from '../api/events'
import type { ClubEventFinancialItem } from '../api/clubFinances.types'
import type { ManagementEvent } from '../api/events.types'
import { toAmount } from '../utils/clubAdminFormat'
import { loadClubDecisions } from '../utils/clubRevisionDecisions'
import { isPastEvent } from '../utils/eventDates'
import { useEventAdminResource } from './useEventAdminResource'
import { joinRequests, loadRefundRequests, needsAction } from './useEventRefundRequests'

export type EventAttention = {
  eventId: string
  refunds: number
  cashCount: number
  cashAmount: number
}

const AT_ONCE = 4

/**
 * Event work waiting on the club. There is no club-wide list for it, so this
 * asks only about events that can have refunds or cash outstanding.
 */
export function useClubAttention(
  accessToken: string,
  clubId: string,
  events: ManagementEvent[],
  finances: ClubEventFinancialItem[],
  ready: boolean,
) {
  // Events reload often; a text key avoids asking again when nothing changed.
  const candidates = useMemo(() => {
    const owing = new Set(
      finances.filter(item => toAmount(item.refundDue) > 0).map(item => item.eventId),
    )
    return JSON.stringify(events
      .filter(event =>
        event.managementRole === 'ORGANIZER' &&
        (event.status === 'PUBLISHED' || event.status === 'CANCELLED'))
      .map(event => {
        const collecting = event.status === 'PUBLISHED' && !event.isFree && !isPastEvent(event)
        return { id: event.id, collecting, owing: owing.has(event.id) }
      })
      .filter(event => event.collecting || event.owing))
  }, [events, finances])

  const load = useCallback(
    async (signal: AbortSignal) => {
      const queue = JSON.parse(candidates) as { id: string; collecting: boolean }[]
      const items: EventAttention[] = []
      const [changes] = await Promise.all([
        loadClubDecisions(accessToken, clubId, signal),
        (async () => {
          for (let start = 0; start < queue.length; start += AT_ONCE) {
            signal.throwIfAborted()
            items.push(...await Promise.all(
              queue.slice(start, start + AT_ONCE).map(async event => {
                const [requests, cash] = await Promise.all([
                  loadRefundRequests(accessToken, event.id, signal),
                  event.collecting
                    ? getPendingEventCashPayments(accessToken, event.id, signal)
                    : null,
                ])
                return {
                  eventId: event.id,
                  refunds: joinRequests(requests.withdrawals, requests.refunds, Date.now())
                    .filter(needsAction).length,
                  cashCount: cash?.payments.length ?? 0,
                  cashAmount: (cash?.payments ?? [])
                    .reduce((sum, payment) => sum + toAmount(payment.amount), 0),
                }
              }),
            ))
          }
        })(),
      ])
      return { events: items, changes: changes.total }
    },
    [accessToken, clubId, candidates],
  )
  return useEventAdminResource(
    JSON.stringify([accessToken, clubId, candidates, 'attention']),
    load,
    { enabled: ready, pollIntervalMs: 60_000 },
  )
}
