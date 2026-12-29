import { useCallback } from 'react'

import { getManagedEvent } from '../api/events'
import type { ManagementEvent } from '../api/events.types'
import { isNotificationUuid } from '../utils/eventNotificationTarget'
import { useEventAdminResource } from './useEventAdminResource'
import { useKept } from './useKept'

type Known = Record<string, Pick<ManagementEvent, 'title' | 'club'> | null>

/** Notifications only carry an event id; this finds the names behind them. */
export function useStaffNotificationEvents(accessToken: string, ids: (string | null)[]) {
  const key = [...new Set(ids.filter(isNotificationUuid))].sort().join()
  const load = useCallback(
    async (signal: AbortSignal): Promise<Known> => Object.fromEntries(
      await Promise.all(key.split(',').map(async id => [
        id,
        // A notification stays readable when its event cannot be opened any more.
        await getManagedEvent(accessToken, id, signal).catch(() => null),
      ] as const)),
    ),
    [accessToken, key],
  )
  const { data } = useEventAdminResource(
    JSON.stringify([accessToken, key, 'notification-events']),
    load,
    { enabled: key !== '', pollIntervalMs: false },
  )
  const known = useKept(data) ?? {}
  return { known, ready: key === '' || key.split(',').every(id => id in known) }
}
