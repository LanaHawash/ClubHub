import {
  createStaffConversation,
  sendStaffConversationMessage,
  markStaffConversationRead,
} from './staff-messaging'

import {
  sendClubGroupMessage,
  markClubGroupRead,
  updateClubGroupMode,
} from './club-group-messaging'

import {
  getPendingMessage,
  retainPendingMessage,
  clearPendingMessage,
} from './messagingPending'

import type {
  StaffMessagingScope,
  StaffRecipient,
  ClubGroupContext,
  ClubGroupMode,
} from './expanded-messaging.types'

export type ExpandedConversationTarget =
  | {
      kind: 'PRIVATE'
      conversationId: string
      scope: StaffMessagingScope
    }
  | {
      kind: 'GROUP'
      clubId: string
      context: ClubGroupContext
    }

export function expandedConversationKey(
  target: ExpandedConversationTarget,
): string {
  if (target.kind === 'PRIVATE') {
    return JSON.stringify([
      `PRIVATE:${target.scope.context}`,
      target.scope.clubId ?? null,
      target.conversationId,
    ])
  }

  return JSON.stringify([
    `GROUP:${target.context}`,
    target.clubId,
    target.clubId,
  ])
}

export function openStaffConversation(
  accessToken: string,
  scope: StaffMessagingScope,
  recipient: StaffRecipient,
  signal?: AbortSignal,
) {
  return createStaffConversation(
    accessToken,
    {
      ...scope,
      recipientAccountId: recipient.accountId,
      recipientScope: recipient.scope,
    },
    signal,
  )
}

export async function sendExpandedMessage(
  accessToken: string,
  target: ExpandedConversationTarget,
  rawBody: string,
  signal?: AbortSignal,
) {
  const body = rawBody.trim()

  if (
    !body ||
    body.length > 4000 ||
    body.includes('\0')
  ) {
    throw new Error(
      'Enter a valid message of up to 4000 characters.',
    )
  }

  const key = expandedConversationKey(target)

  const pending = getPendingMessage(
    accessToken,
    key,
  )

  if (pending && pending.body !== body) {
    throw new Error(
      'Retry the pending message before sending a different message.',
    )
  }

  const attempt = pending ?? {
    clientMessageId: crypto.randomUUID(),
    body,
  }

  retainPendingMessage(
    accessToken,
    key,
    attempt,
  )

  const message =
    target.kind === 'PRIVATE'
      ? await sendStaffConversationMessage(
          accessToken,
          target.conversationId,
          {
            ...target.scope,
            ...attempt,
          },
          signal,
        )
      : await sendClubGroupMessage(
          accessToken,
          target.clubId,
          {
            context: target.context,
            ...attempt,
          },
          signal,
        )

  clearPendingMessage(
    accessToken,
    key,
    attempt,
  )

  return message
}

export function getExpandedPendingMessage(
  accessToken: string,
  target: ExpandedConversationTarget,
) {
  return getPendingMessage(
    accessToken,
    expandedConversationKey(target),
  )
}

export function discardExpandedPendingMessage(
  accessToken: string,
  target: ExpandedConversationTarget,
) {
  const key = expandedConversationKey(target)

  const pending = getPendingMessage(
    accessToken,
    key,
  )

  if (pending) {
    clearPendingMessage(
      accessToken,
      key,
      pending,
    )
  }
}

export function markExpandedConversationRead(
  accessToken: string,
  target: ExpandedConversationTarget,
  throughSequence: string,
  signal?: AbortSignal,
) {
  if (target.kind === 'PRIVATE') {
    return markStaffConversationRead(
      accessToken,
      target.conversationId,
      {
        ...target.scope,
        throughSequence,
      },
      signal,
    )
  }

  return markClubGroupRead(
    accessToken,
    target.clubId,
    {
      context: target.context,
      throughSequence,
    },
    signal,
  )
}

export function changeExpandedGroupMode(
  accessToken: string,
  clubId: string,
  mode: ClubGroupMode,
  signal?: AbortSignal,
) {
  return updateClubGroupMode(
    accessToken,
    clubId,
    {
      context: 'CLUB_ADMIN',
      mode,
    },
    signal,
  )
}