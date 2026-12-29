import { useCallback, useMemo } from 'react'
import { getClubMembers } from '../api/clubMembers'
import { useEventAdminResource } from './useEventAdminResource'

/** Finds a profile photo by university ID, or null when there is none. */
export type PhotoLookup = (universityId: string | null | undefined) => string | null

/**
 * Only the club's member list carries profile photos. Other lists match on the
 * university ID; anyone who was never a member is shown by their initials.
 */
export function useMemberPhotos(
  accessToken: string,
  clubId: string | null | undefined,
): PhotoLookup {
  const load = useCallback(
    (signal: AbortSignal) => getClubMembers(accessToken, clubId ?? '', signal),
    [accessToken, clubId],
  )
  const { data } = useEventAdminResource(
    JSON.stringify([accessToken, clubId, 'member-photos']),
    load,
    { enabled: Boolean(clubId), pollIntervalMs: 60_000 },
  )
  const photos = useMemo(
    () => new Map(
      (data?.members ?? []).map(member => [
        member.universityId,
        member.profilePhotoUrl,
      ]),
    ),
    [data],
  )
  return useCallback(
    universityId => (universityId ? photos.get(universityId) ?? null : null),
    [photos],
  )
}
