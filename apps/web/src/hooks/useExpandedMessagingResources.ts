import { useCallback } from 'react'

import {
  getStaffRecipients,
  getStaffConversations,
  getStaffConversationMessages,
  getStaffMessagingUnreadCount,
} from '../api/staff-messaging'

import {
  getClubGroups,
  getClubGroupConversation,
  getClubGroupMessages,
  getClubGroupUnreadCount,
} from '../api/club-group-messaging'

import type {
  StaffMessagingScope,
  StaffMessagingContext,
  ClubGroupContext,
} from '../api/expanded-messaging.types'

import {
  useEventAdminResource,
} from './useEventAdminResource'

const CONVERSATION_PAGE_SIZE = 20
const MESSAGE_PAGE_SIZE = 30
const RECIPIENT_PAGE_SIZE = 50
const POLL_INTERVAL_MS = 15_000

function staffScope(
  context: StaffMessagingContext,
  clubId?: string,
): StaffMessagingScope {
  if (context === 'CLUB_ADMIN') {
    if (!clubId) {
      throw new Error(
        'A club messaging context is required.',
      )
    }

    return {
      context,
      clubId,
    }
  }

  return {
    context,
  }
}

function validStaffScope(
  context: StaffMessagingContext,
  clubId?: string,
): boolean {
  return context !== 'CLUB_ADMIN' ||
    Boolean(clubId)
}

// Private conversation discovery

export function useStaffConversations(
  accessToken: string,
  scope: StaffMessagingScope,
  page = 1,
  enabled = true,
) {
  const { context, clubId } = scope

  const load = useCallback(
    (signal: AbortSignal) =>
      getStaffConversations(
        accessToken,
        {
          ...staffScope(context, clubId),
          page,
          limit: CONVERSATION_PAGE_SIZE,
        },
        signal,
      ),
    [accessToken, context, clubId, page],
  )

  return useEventAdminResource(
    JSON.stringify([
      'staff-conversations',
      accessToken,
      context,
      clubId,
      page,
    ]),
    load,
    {
    silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        validStaffScope(context, clubId),

      pollIntervalMs: POLL_INTERVAL_MS,
    },
  )
}

// Private message history

export function useStaffMessageHistory(
  accessToken: string,
  scope: StaffMessagingScope,
  conversationId: string | null,
  beforeSequence?: string,
  enabled = true,
) {
  const { context, clubId } = scope

  const load = useCallback(
    (signal: AbortSignal) => {
      if (!conversationId) {
        throw new Error(
          'No conversation selected.',
        )
      }

      return getStaffConversationMessages(
        accessToken,
        conversationId,
        {
          ...staffScope(context, clubId),
          beforeSequence,
          limit: MESSAGE_PAGE_SIZE,
        },
        signal,
      )
    },
    [
      accessToken,
      context,
      clubId,
      conversationId,
      beforeSequence,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'staff-message-history',
      accessToken,
      context,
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
        validStaffScope(context, clubId),

      pollIntervalMs:
        beforeSequence === undefined
          ? POLL_INTERVAL_MS
          : false,
    },
  )
}

// Private unread count

export function useStaffUnreadCount(
  accessToken: string,
  scope: StaffMessagingScope,
  enabled = true,
) {
  const { context, clubId } = scope

  const load = useCallback(
    (signal: AbortSignal) =>
      getStaffMessagingUnreadCount(
        accessToken,
        staffScope(context, clubId),
        signal,
      ),
    [accessToken, context, clubId],
  )

  const resource = useEventAdminResource(
    JSON.stringify([
      'staff-unread-count',
      accessToken,
      context,
      clubId,
    ]),
    load,
    {
        silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        validStaffScope(context, clubId),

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

// Authorized recipient discovery

export function useStaffRecipients(
  accessToken: string,
  scope: StaffMessagingScope,
  search = '',
  cursor?: string,
  enabled = true,
) {
  const { context, clubId } = scope
  const normalizedSearch = search.trim()

  const load = useCallback(
    (signal: AbortSignal) =>
      getStaffRecipients(
        accessToken,
        {
          ...staffScope(context, clubId),
          search: normalizedSearch || undefined,
          cursor,
          limit: RECIPIENT_PAGE_SIZE,
        },
        signal,
      ),
    [
      accessToken,
      context,
      clubId,
      normalizedSearch,
      cursor,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'staff-recipients',
      accessToken,
      context,
      clubId,
      normalizedSearch,
      cursor,
    ]),
    load,
    {
        silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        context !== 'STUDENT' &&
        validStaffScope(context, clubId),

      pollIntervalMs: false,
    },
  )
}

// Automatically discovered membership groups

export function useClubGroups(
  accessToken: string,
  context: ClubGroupContext,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) =>
      getClubGroups(
        accessToken,
        { context },
        signal,
      ),
    [accessToken, context],
  )

  const resource = useEventAdminResource(
    JSON.stringify([
      'club-groups',
      accessToken,
      context,
    ]),
    load,
    {
        silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken),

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

// Selected group details and permissions

export function useClubGroupConversation(
  accessToken: string,
  context: ClubGroupContext,
  clubId: string | null,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!clubId) {
        throw new Error(
          'No club group selected.',
        )
      }

      return getClubGroupConversation(
        accessToken,
        clubId,
        { context },
        signal,
      )
    },
    [accessToken, context, clubId],
  )

  return useEventAdminResource(
    JSON.stringify([
      'club-group-conversation',
      accessToken,
      context,
      clubId,
    ]),
    load,
    {
        silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(clubId),

      pollIntervalMs: POLL_INTERVAL_MS,
    },
  )
}

// Group message history

export function useClubGroupHistory(
  accessToken: string,
  context: ClubGroupContext,
  clubId: string | null,
  beforeSequence?: string,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!clubId) {
        throw new Error(
          'No club group selected.',
        )
      }

      return getClubGroupMessages(
        accessToken,
        clubId,
        {
          context,
          beforeSequence,
          limit: MESSAGE_PAGE_SIZE,
        },
        signal,
      )
    },
    [
      accessToken,
      context,
      clubId,
      beforeSequence,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'club-group-history',
      accessToken,
      context,
      clubId,
      beforeSequence,
    ]),
    load,
    {
        silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(clubId),

      pollIntervalMs:
        beforeSequence === undefined
          ? POLL_INTERVAL_MS
          : false,
    },
  )
}

// Individual group unread count

export function useClubGroupUnreadCount(
  accessToken: string,
  context: ClubGroupContext,
  clubId: string | null,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!clubId) {
        throw new Error(
          'No club group selected.',
        )
      }

      return getClubGroupUnreadCount(
        accessToken,
        clubId,
        { context },
        signal,
      )
    },
    [accessToken, context, clubId],
  )

  const resource = useEventAdminResource(
    JSON.stringify([
      'club-group-unread-count',
      accessToken,
      context,
      clubId,
    ]),
    load,
    {
        silentRefresh: true,
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(clubId),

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