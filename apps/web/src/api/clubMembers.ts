import type {
  ClubMembersResponse,
} from './clubMembers.types'

export async function getClubMembers(
  accessToken: string,

  clubId: string,

  signal?: AbortSignal,
): Promise<ClubMembersResponse> {
  const response = await fetch(
    `/api/clubs/${encodeURIComponent(clubId)}/admin/members`,

    {
      method: 'GET',

      cache: 'no-store',

      signal,

      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  )

  if (!response.ok) {
    const body: {
      message?: string | string[]
    } = await response.json().catch(() => ({}))

    const message =
      Array.isArray(body.message)
        ? body.message.join(' ')
        : body.message

    throw new Error(
      message ||
      (
        response.status === 403
          ? 'Your club administrator access is no longer active.'
          : `Unable to load club members (${response.status}).`
      ),
    )
  }

  return response.json() as Promise<ClubMembersResponse>
}