import { eventRequest } from './events'

import type {
  ClubMessage,
  ConversationHistory,
  ConversationList,
  ConversationQuery,
  CreatedConversation,
  MarkConversationReadInput,
  MarkConversationReadResponse,
  MessageHistoryQuery,
  MessagingContext,
  MessagingUnreadCount,
  SendMessageInput,
} from './messages.types'

function queryString(
  query: Record<
    string,
    string | number | undefined
  >,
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

export function getConversations(
  accessToken: string,
  query: ConversationQuery,
  signal?: AbortSignal,
) {
  return eventRequest<ConversationList>(
    `/messages/conversations${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function createConversation(
  accessToken: string,
  clubId: string,
  signal?: AbortSignal,
) {
  return eventRequest<CreatedConversation>(
    '/messages/conversations',
    {
      method: 'POST',
      accessToken,
      body: { clubId },
      signal,
    },
  )
}

export function getConversationMessages(
  accessToken: string,
  conversationId: string,
  query: MessageHistoryQuery,
  signal?: AbortSignal,
) {
  return eventRequest<ConversationHistory>(
    `/messages/conversations/${id(conversationId)}/messages${queryString(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

export function sendConversationMessage(
  accessToken: string,
  conversationId: string,
  input: SendMessageInput,
  signal?: AbortSignal,
) {
  return eventRequest<ClubMessage>(
    `/messages/conversations/${id(conversationId)}/messages`,
    {
      method: 'POST',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function markConversationRead(
  accessToken: string,
  conversationId: string,
  input: MarkConversationReadInput,
  signal?: AbortSignal,
) {
  return eventRequest<MarkConversationReadResponse>(
    `/messages/conversations/${id(conversationId)}/read`,
    {
      method: 'PATCH',
      accessToken,
      body: input,
      signal,
    },
  )
}

export function getMessagingUnreadCount(
  accessToken: string,
  context: MessagingContext,
  signal?: AbortSignal,
) {
  return eventRequest<MessagingUnreadCount>(
    `/messages/unread-count${queryString(context)}`,
    {
      accessToken,
      signal,
    },
  )
}