import { useCallback } from 'react'

import {
  getConversations,
  getConversationMessages,
  getMessagingUnreadCount,
} from '../api/messages'

import type {
  MessagingContext,
} from '../api/messages.types'

import {
  useEventAdminResource,
} from './useEventAdminResource'

const CONVERSATION_PAGE_SIZE = 20
const MESSAGE_PAGE_SIZE = 30
const POLL_INTERVAL_MS = 15_000

function messagingContext(
  side: MessagingContext['side'],
  clubId?: string,
): MessagingContext {
  if (side === 'CLUB') {
    if (!clubId) {
      throw new Error(
        'A club messaging context is required.',
      )
    }

    return {
      side: 'CLUB',
      clubId,
    }
  }

  return {
    side: 'STUDENT',
  }
}

export function useMessagingConversations(
  accessToken: string,
  context: MessagingContext,
  page = 1,
  enabled = true,
) {
  const side = context.side
  const clubId = context.clubId

  const load = useCallback(
    (signal: AbortSignal) =>
      getConversations(
        accessToken,
        {
          ...messagingContext(side, clubId),
          page,
          limit: CONVERSATION_PAGE_SIZE,
        },
        signal,
      ),
    [
      accessToken,
      side,
      clubId,
      page,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'messaging-conversations',
      accessToken,
      side,
      clubId,
      page,
    ]),
    load,
    {
      silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        (side === 'STUDENT' || Boolean(clubId)),

      pollIntervalMs: POLL_INTERVAL_MS,
    },
  )
}

export function useMessagingHistory(
  accessToken: string,
  context: MessagingContext,
  conversationId: string | null,
  beforeSequence?: string,
  enabled = true,
) {
  const side = context.side
  const clubId = context.clubId

  const load = useCallback(
    (signal: AbortSignal) => {
      if (!conversationId) {
        throw new Error(
          'No conversation selected.',
        )
      }

      return getConversationMessages(
        accessToken,
        conversationId,
        {
          ...messagingContext(side, clubId),
          beforeSequence,
          limit: MESSAGE_PAGE_SIZE,
        },
        signal,
      )
    },
    [
      accessToken,
      side,
      clubId,
      conversationId,
      beforeSequence,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'messaging-history',
      accessToken,
      side,
      clubId,
      conversationId,
      beforeSequence,
    ]),
    load,
    {
      silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(conversationId) &&
        (side === 'STUDENT' || Boolean(clubId)),

      pollIntervalMs:
        beforeSequence === undefined
          ? POLL_INTERVAL_MS
          : false,
    },
  )
}

export function useMessagingUnreadCount(
  accessToken: string,
  context: MessagingContext,
  enabled = true,
) {
  const side = context.side
  const clubId = context.clubId

  const load = useCallback(
    (signal: AbortSignal) =>
      getMessagingUnreadCount(
        accessToken,
        messagingContext(side, clubId),
        signal,
      ),
    [
      accessToken,
      side,
      clubId,
    ],
  )

  const resource = useEventAdminResource(
    JSON.stringify([
      'messaging-unread-count',
      accessToken,
      side,
      clubId,
    ]),
    load,
    {
      silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        (side === 'STUDENT' || Boolean(clubId)),

      pollIntervalMs: POLL_INTERVAL_MS,
    },
  )

  return {
    ...resource,

    unreadCount: resource.error
      ? null
      : resource.data?.unreadCount ?? null,
  }
}