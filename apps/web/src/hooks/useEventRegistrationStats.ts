import { useCallback } from 'react'

import {
  getEventRoster,
} from '../api/events'

import {
  useEventAdminResource,
} from './useEventAdminResource'

export function useEventRegistrationStats(
  accessToken: string,
  eventId: string,
  enabled: boolean,
  refreshVersion: number,
) {
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!enabled) {
        return null
      }

      const roster = await getEventRoster(
        accessToken,
        eventId,
        {
          page: 1,
          limit: 1,
        },
        signal,
      )

      if (roster.eventId !== eventId) {
        throw new Error(
          'Registration statistics do not match this event.',
        )
      }

      return roster.summary
    },
    [
      accessToken,
      eventId,
      enabled,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      accessToken,
      eventId,
      enabled,
      refreshVersion,
    ]),
    load,
  )
}