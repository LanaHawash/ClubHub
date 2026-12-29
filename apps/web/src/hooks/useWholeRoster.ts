import { useCallback } from 'react'

import { getEventRoster } from '../api/events'
import type { EventRosterItem, EventRosterSummary } from '../api/eventRoster.types.ts'
import { useEventAdminResource } from './useEventAdminResource'
import { useKept } from './useKept'
import { loadAllPages } from './useStaffEventApprovals'

/** Everyone who registered for an event, for lists that scroll instead of paging. */
export function useWholeRoster(accessToken: string, eventId: string, refreshVersion: number) {
  const load = useCallback(
    async (signal: AbortSignal) => {
      const summaries: EventRosterSummary[] = []
      const items = await loadAllPages<EventRosterItem>(async (page, limit) => {
        const result = await getEventRoster(accessToken, eventId, { page, limit }, signal)
        summaries.push(result.summary)
        return result
      }, signal)
      return {
        summary: summaries[0],
        // Someone registering between two pages must not appear twice.
        items: [...new Map(items.map(item => [item.id, item])).values()],
      }
    },
    [accessToken, eventId],
  )
  const { data, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, eventId, refreshVersion, 'whole-roster']),
    load,
  )
  return { data: useKept(data), loading, error, refresh }
}

export type WholeRoster = ReturnType<typeof useWholeRoster>
