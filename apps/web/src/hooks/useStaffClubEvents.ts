import { useCallback, useMemo } from 'react'

import { getManagedEvents } from '../api/events'
import type { ManagementEvent } from '../api/events.types'
import { useEventAdminResource } from './useEventAdminResource'
import { useKept } from './useKept'
import { loadAllPages } from './useStaffEventApprovals'

/** Every published or cancelled event of a club, for Deanship and supervisors. */
export function useStaffClubEvents(accessToken: string, clubId: string) {
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [published, cancelled] = await Promise.all(
        (['PUBLISHED', 'CANCELLED'] as const).map(status => loadAllPages<ManagementEvent>(
          (page, limit) => getManagedEvents(accessToken, clubId, { page, limit, status }, signal),
          signal,
        )),
      )
      // An event cancelled between the two requests appears in both.
      return [...new Map([...published, ...cancelled].map(event => [event.id, event])).values()]
    },
    [accessToken, clubId],
  )
  const { data, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, clubId, 'staff-club-events']),
    load,
  )
  const events = useKept(data)
  return useMemo(() => ({ events, loading, error, refresh }), [events, loading, error, refresh])
}
