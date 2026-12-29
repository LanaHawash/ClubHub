import { useCallback } from 'react'

import { loadClubs, type DirectoryClub } from './useDeanshipOverview'
import { useEventAdminResource } from './useEventAdminResource'

/** Which active clubs each supervisor looks after. */
export function useSupervisorClubs(accessToken: string) {
  const load = useCallback(
    (signal: AbortSignal) =>
      loadClubs<DirectoryClub>('/api/clubs/admin/all', accessToken, signal),
    [accessToken],
  )
  const { data, error } = useEventAdminResource(
    JSON.stringify([accessToken, 'supervisor-clubs']),
    load,
    { pollIntervalMs: 60_000 },
  )

  return {
    textFor(supervisorId: string) {
      if (error) return 'Could not be loaded'
      if (!data) return 'Loading…'
      return data
        .filter(club => club.supervisorId === supervisorId && club.status === 'ACTIVE')
        .map(club => club.name)
        .sort()
        .join(', ') || 'No club yet'
    },
  }
}
