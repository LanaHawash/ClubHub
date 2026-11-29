import type {
  DeanshipBoardNominationsResponse,
} from './boardNominations.types'

export async function getClubBoardNominations(
  accessToken: string,
  clubId: string,
  signal?: AbortSignal,
): Promise<DeanshipBoardNominationsResponse> {
  const response = await fetch(
    `/api/clubs/${encodeURIComponent(clubId)}/board-nominations`,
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
      `Unable to load board nominations (${response.status}).`,
    )
  }

  return response.json() as Promise<DeanshipBoardNominationsResponse>
}
export type WithdrawBoardNominationResponse = {
  nomination: {
    id: string

    status:
      | 'PENDING_PAYMENT'
      | 'PAYMENT_PROCESSING'
      | 'QUALIFIED'
      | 'EXPIRED'
      | 'WITHDRAWN'
  }

  alreadyWithdrawn: boolean
}

export async function withdrawBoardNomination(
  accessToken: string,
  clubId: string,
  nominationId: string,
): Promise<WithdrawBoardNominationResponse> {
  const response = await fetch(
    `/api/clubs/${encodeURIComponent(clubId)}/board-nominations/${encodeURIComponent(nominationId)}/withdraw`,
    {
      method: 'PATCH',

      cache: 'no-store',

      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  )

  if (!response.ok) {
    const body: {
      message?: string | string[]
    } = await response.json().catch(() => ({}))

    throw new Error(
      Array.isArray(body.message)
        ? body.message.join(' ')
        : body.message ||
          `Unable to withdraw nomination (${response.status}).`,
    )
  }

  return response.json()
}