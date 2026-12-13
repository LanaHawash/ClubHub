import { useCallback } from 'react'

import {
  getEventFinances,
} from '../api/eventFinances'

import type {
  EventFinancialSummary,
} from '../api/eventFinances.types'

import {
  useEventAdminResource,
} from './useEventAdminResource'

export function useEventFinancialSummary(
  accessToken: string,
  eventId: string,
  enabled = true,
  refreshVersion = 0,
) {
  const load = useCallback(
    (signal: AbortSignal) =>
      getEventFinances(
        accessToken,
        eventId,
        signal,
      ),
    [accessToken, eventId],
  )

  return useEventAdminResource<EventFinancialSummary>(
    JSON.stringify([
      accessToken,
      eventId,
      refreshVersion,
      'finances',
    ]),
    load,
    {
      enabled,
      pollIntervalMs: 15_000,
    },
  )
}
