import { eventRequest } from './events'

import type {
  ClubGroupScope,
  ClubGroupList,
  ClubGroupConversation,
  ClubGroupMessageQuery,
  ClubGroupMessageHistory,
  ClubGroupMessage,
  SendClubGroupMessageInput,
  MarkClubGroupReadInput,
  UpdateClubGroupModeInput,
  UpdateClubGroupModeResponse,
  ExpandedMessagingReadResponse,
  ExpandedMessagingUnreadCount,
} from './expanded-messaging.types'

function queryString(
  query: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, String(value))
    }
  }

  const encoded = params.toString()

  return encoded ? `?${encoded}` : ''
}

const id = encodeURIComponent

export function getClubGroups(
  accessToken: string,
  scope: ClubGroupScope,
  signal?: AbortSignal,
) {
  return eventRequest<ClubGroupList>(
    `/club-group-messages${queryString(scope)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getClubGroupConversation(
  accessToken: string,
  clubId: string,
  scope: ClubGroupScope,
  signal?: AbortSignal,
) {
  return eventRequest<ClubGroupConversation>(
    `/club-group-messages/${id(clubId)}${queryString(scope)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getClubGroupMessages(
  accessToken: string,
  clubId: string,
  query: ClubGroupMessageQuery,
  signal?: AbortSignal,
) {
  return eventRequest<ClubGroupMessageHistory>(
    `/club-group-messages/${id(clubId)}/messages${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function sendClubGroupMessage(
  accessToken: string,
  clubId: string,
  input: SendClubGroupMessageInput,
  signal?: AbortSignal,
) {
  return eventRequest<ClubGroupMessage>(
    `/club-group-messages/${id(clubId)}/messages`,
    {
      method: 'POST',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function markClubGroupRead(
  accessToken: string,
  clubId: string,
  input: MarkClubGroupReadInput,
  signal?: AbortSignal,
) {
  return eventRequest<ExpandedMessagingReadResponse>(
    `/club-group-messages/${id(clubId)}/read`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function getClubGroupUnreadCount(
  accessToken: string,
  clubId: string,
  scope: ClubGroupScope,
  signal?: AbortSignal,
) {
  return eventRequest<ExpandedMessagingUnreadCount>(
    `/club-group-messages/${id(clubId)}/unread-count${queryString(scope)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function updateClubGroupMode(
  accessToken: string,
  clubId: string,
  input: UpdateClubGroupModeInput,
  signal?: AbortSignal,
) {
  return eventRequest<UpdateClubGroupModeResponse>(
    `/club-group-messages/${id(clubId)}/mode`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
      signal,
    },
  )
}