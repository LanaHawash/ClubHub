import { useCallback } from 'react'

import {
  getEventAttendance,
} from '../api/eventAttendance'

import {
  useEventAdminResource,
} from './useEventAdminResource'

export function useEventAttendance(
  accessToken: string,
  eventId: string,
  enabled = true,
) {
  const loadAttendance = useCallback(
    (signal: AbortSignal) =>
      getEventAttendance(
        accessToken,
        eventId,
        signal,
      ),
    [
      accessToken,
      eventId,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'event-attendance',
      accessToken,
      eventId,
    ]),

    loadAttendance,

    {
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(eventId),

      pollIntervalMs: 15_000,
    },
  )
}