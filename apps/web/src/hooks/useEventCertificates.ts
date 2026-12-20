import { useCallback } from 'react'
import { getEventCertificates } from '../api/eventCertificates'
import { useEventAdminResource } from './useEventAdminResource'

export function useEventCertificates(
  accessToken: string,
  eventId: string,
  page = 1,
  limit = 20,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) => getEventCertificates(accessToken, eventId, page, limit, signal),
    [accessToken, eventId, page, limit],
  )
  return useEventAdminResource(
    JSON.stringify(['event-certificates', accessToken, eventId, page, limit]),
    load,
    { enabled: enabled && Boolean(accessToken) && Boolean(eventId), pollIntervalMs: 15_000 },
  )
}
