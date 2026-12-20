import {
  useCallback,
} from 'react'

import {
  getEventCertificateConfiguration,
} from '../api/eventCertificateConfiguration'

import {
  useEventAdminResource,
} from './useEventAdminResource'

export function useEventCertificateConfiguration(
  accessToken: string,
  eventId: string,
  enabled = true,
) {
  const loadConfiguration = useCallback(
    (signal: AbortSignal) =>
      getEventCertificateConfiguration(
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
      'event-certificate-configuration',
      accessToken,
      eventId,
    ]),

    loadConfiguration,

    {
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(eventId),

      pollIntervalMs: false,
    },
  )
}