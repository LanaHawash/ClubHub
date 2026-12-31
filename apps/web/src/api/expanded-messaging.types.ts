// Private messaging

export type StaffMessagingContext =
  | 'STUDENT'
  | 'CLUB_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type StaffMessagingScope =
  | {
      context: 'CLUB_ADMIN'
      clubId: string
    }
  | {
      context: 'STUDENT' | 'SUPERVISOR' | 'DEANSHIP'
      clubId?: never
    }

export type MessagingClubIdentity = {
  id: string
  name: string
}

export type StaffMessage = {
  id: string
  conversationId: string
  senderParticipantId: string
  clientMessageId?: string
  body: string
  sequence: string
  createdAt: string
}

export type StaffRecipient = {
  accountId: string
  displayName: string
  scope: StaffMessagingScope
  clubName: string | null
}

export type StaffConversationRecipient = {
  accountId: string
  participantId: string
  context: StaffMessagingContext
  displayName: string
  club: MessagingClubIdentity | null
}

export type CreatedStaffConversation = {
  id: string
  createdAt: string
  updatedAt: string
  lastSequence: string
}

export type StaffConversation =
  CreatedStaffConversation & {
    selfParticipantId: string
    recipient: StaffConversationRecipient
    lastReadSequence: string
    unreadCount: number
    lastMessage: StaffMessage | null
  }

export type StaffConversationList = {
  items: StaffConversation[]
  page: number
  limit: number
  hasMore: boolean
}

export type StaffRecipientList = {
  items: StaffRecipient[]
  hasMore: boolean
  nextCursor: string | null
}

export type StaffMessageHistory = {
  conversationId: string
  selfParticipantId: string
  lastReadSequence: string
  items: StaffMessage[]
  hasMore: boolean
  nextBeforeSequence: string | null
}

export type StaffConversationQuery =
  StaffMessagingScope & {
    page?: number
    limit?: number
  }

export type StaffRecipientQuery =
  StaffMessagingScope & {
    search?: string
    limit?: number
    cursor?: string
  }

export type StaffMessageQuery =
  StaffMessagingScope & {
    beforeSequence?: string
    limit?: number
  }

export type CreateStaffConversationInput =
  StaffMessagingScope & {
    recipientAccountId: string
    recipientScope: StaffMessagingScope
  }

export type SendStaffMessageInput =
  StaffMessagingScope & {
    clientMessageId: string
    body: string
  }

export type MarkStaffConversationReadInput =
  StaffMessagingScope & {
    throughSequence: string
  }

// Shared response types

export type ExpandedMessagingUnreadCount = {
  unreadCount: number
}

export type ExpandedMessagingReadResponse = {
  conversationId: string
  lastReadSequence: string
}

// Club group messaging

export type ClubGroupContext =
  | 'STUDENT'
  | 'CLUB_ADMIN'

export type ClubGroupMode =
  | 'EVERYONE'
  | 'ADMINS_ONLY'

export type ClubGroupScope = {
  context: ClubGroupContext
}

export type ClubGroupMessage = {
  id: string
  conversationId: string
  senderAccountId: string
  senderDisplayName?: string
  clientMessageId?: string
  body: string
  sequence: string
  createdAt: string
}

export type ClubGroupConversation = {
  id: string
  clubId: string
  mode: ClubGroupMode
  canSend: boolean
  canChangeMode: boolean
  lastSequence: string
  lastReadSequence: string
  unreadCount: number
  lastMessage: ClubGroupMessage | null
}

export type ClubGroupListItem =
  ClubGroupConversation & {
    club: MessagingClubIdentity
    context: ClubGroupContext
  }

export type ClubGroupList = {
  items: ClubGroupListItem[]
  unreadCount: number
}

export type ClubGroupMessageHistory = {
  conversationId: string
  historyScopeKey: string
  mode: ClubGroupMode
  canSend: boolean
  lastReadSequence: string
  items: ClubGroupMessage[]
  hasMore: boolean
  nextBeforeSequence: string | null
}

export type ClubGroupMessageQuery =
  ClubGroupScope & {
    beforeSequence?: string
    limit?: number
  }

export type SendClubGroupMessageInput =
  ClubGroupScope & {
    clientMessageId: string
    body: string
  }

export type MarkClubGroupReadInput =
  ClubGroupScope & {
    throughSequence: string
  }

export type UpdateClubGroupModeInput =
  ClubGroupScope & {
    mode: ClubGroupMode
  }

export type UpdateClubGroupModeResponse = {
  id: string
  clubId: string
  mode: ClubGroupMode
}