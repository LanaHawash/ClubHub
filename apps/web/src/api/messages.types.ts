export type MessagingSide =
  | 'STUDENT'
  | 'CLUB'

export type MessagingContext =
  | {
      side: 'STUDENT'
      clubId?: never
    }
  | {
      side: 'CLUB'
      clubId: string
    }

export type MessagingClub = {
  id: string
  name: string
  status: 'ACTIVE' | 'ARCHIVED'
}

export type ClubMessage = {
  id: string
  conversationId: string
  side: MessagingSide
  body: string
  sequence: string
  createdAt: string
  senderAccountId?: string
}

export type ConversationIdentity = {
  studentAccountId?: string
  studentDisplayName?: string | null
}

export type CreatedConversation = {
  id: string
  club: MessagingClub
  createdAt: string
  updatedAt: string
  lastSequence: string
}

export type ClubConversation =
  CreatedConversation &
  ConversationIdentity & {
    lastReadSequence: string
    unreadCount: number
    readOnly: boolean
    lastMessage: ClubMessage | null
  }

export type ConversationList = {
  items: ClubConversation[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}

export type ConversationHistory =
  ConversationIdentity & {
    conversationId: string
    club: MessagingClub
    readOnly: boolean
    items: ClubMessage[]
    hasMore: boolean
    nextBeforeSequence: string | null
  }

export type ConversationQuery =
  MessagingContext & {
    page?: number
    limit?: number
  }

export type MessageHistoryQuery =
  MessagingContext & {
    beforeSequence?: string
    limit?: number
  }

export type SendMessageInput =
  MessagingContext & {
    clientMessageId: string
    body: string
  }

export type MarkConversationReadInput =
  MessagingContext & {
    throughSequence: string
  }

export type MarkConversationReadResponse = {
  conversationId: string
  lastReadSequence: string
}

export type MessagingUnreadCount = {
  unreadCount: number
}