import { eventRequest } from './events'

import type {
  StaffMessagingScope,
  StaffConversationQuery,
  StaffConversationList,
  StaffRecipientQuery,
  StaffRecipientList,
  StaffMessageQuery,
  StaffMessageHistory,
  StaffMessage,
  CreatedStaffConversation,
  CreateStaffConversationInput,
  SendStaffMessageInput,
  MarkStaffConversationReadInput,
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

export function getStaffRecipients(
  accessToken: string,
  query: StaffRecipientQuery,
  signal?: AbortSignal,
) {
  return eventRequest<StaffRecipientList>(
    `/staff-messages/recipients${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function getStaffConversations(
  accessToken: string,
  query: StaffConversationQuery,
  signal?: AbortSignal,
) {
  return eventRequest<StaffConversationList>(
    `/staff-messages/conversations${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function createStaffConversation(
  accessToken: string,
  input: CreateStaffConversationInput,
  signal?: AbortSignal,
) {
  return eventRequest<CreatedStaffConversation>(
    '/staff-messages/conversations',
    {
      method: 'POST',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function getStaffConversationMessages(
  accessToken: string,
  conversationId: string,
  query: StaffMessageQuery,
  signal?: AbortSignal,
) {
  return eventRequest<StaffMessageHistory>(
    `/staff-messages/conversations/${id(conversationId)}/messages${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function sendStaffConversationMessage(
  accessToken: string,
  conversationId: string,
  input: SendStaffMessageInput,
  signal?: AbortSignal,
) {
  return eventRequest<StaffMessage>(
    `/staff-messages/conversations/${id(conversationId)}/messages`,
    {
      method: 'POST',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function markStaffConversationRead(
  accessToken: string,
  conversationId: string,
  input: MarkStaffConversationReadInput,
  signal?: AbortSignal,
) {
  return eventRequest<ExpandedMessagingReadResponse>(
    `/staff-messages/conversations/${id(conversationId)}/read`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function getStaffMessagingUnreadCount(
  accessToken: string,
  scope: StaffMessagingScope,
  signal?: AbortSignal,
) {
  return eventRequest<ExpandedMessagingUnreadCount>(
    `/staff-messages/unread-count${queryString(scope)}`,
    {
      accessToken,
      signal,
    },
  )
}