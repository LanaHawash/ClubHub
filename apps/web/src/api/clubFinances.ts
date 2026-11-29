import type {
  ClubFinancesResponse,
} from './clubFinances.types'

export async function getClubFinances(
  accessToken: string,
  clubId: string,
  year?: number,
  signal?: AbortSignal,
): Promise<ClubFinancesResponse> {
  const query =
    year === undefined
      ? ''
      : `?year=${encodeURIComponent(String(year))}`

  const response = await fetch(
    `/api/clubs/${encodeURIComponent(clubId)}/admin/finances/memberships${query}`,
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
      `Unable to load club finances (${response.status}).`,
    )
  }

  return response.json() as Promise<ClubFinancesResponse>
}