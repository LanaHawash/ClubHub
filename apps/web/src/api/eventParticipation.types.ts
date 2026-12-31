import type {
  EventDeliveryMode,
} from './events.types.ts'

import type {
  EventParticipationType,
} from './eventRegistrations.types.ts'

// PARTICIPANT INVITATIONS

export type ParticipantInvitationKind =
  | 'QR'
  | 'ONLINE'

export type InvitationEventSummary = {
  id: string
  title: string

  startsAt: string | null
  endsAt: string | null

  startDate: string | null
  endDate: string | null

  deliveryMode: EventDeliveryMode | null

  issuesCertificate: boolean

  location: string | null
  imageUrl: string | null

  club: {
    id: string
    name: string
  }
}

export type ParticipantInvitationSummary = {
  invitationId: string
  registrationId: string

  generation: number

  participationType: EventParticipationType

  kind: ParticipantInvitationKind

  issuedAt: string

  ready: boolean

  event: InvitationEventSummary
}

export type ParticipantInvitationList = {
  items: ParticipantInvitationSummary[]
  total: number
}

type InvitationDetailsBase =
  Omit<ParticipantInvitationSummary, 'kind' | 'ready'> & {
    revision: number
  }

export type ParticipantInvitation =
  InvitationDetailsBase & (
    | {
        kind: 'QR'

        ready: true

        meetingLink: null
        qrPayload: string
        shortCode: string
      }
    | {
        kind: 'ONLINE'

        ready: boolean

        meetingLink: string | null
        qrPayload: null
        shortCode: null
      }
  )

// EVENT NOTIFICATIONS

export type EventNotificationState =
  | 'ALL'
  | 'READ'
  | 'UNREAD'

  export type EventNotificationTargetKind =
  | 'event'
  | 'event-registration'
  | 'event-withdrawal'
  | 'event-refund'
  | 'event-revision'
  | 'event-cancellation'

export type EventNotificationTarget = {
  kind: EventNotificationTargetKind
  id: string
}


export type EventNotification = {
  id: string

  eventId: string | null

  kind: string

  title: string
  body: string

  targetReference: unknown | null

  createdAt: string
  readAt: string | null

  isRead: boolean
}

export type NotificationScope = {
  context?: 'PERSONAL' | 'CLUB_ADMIN' | 'STAFF'
  contextClubId?: string
}

export type EventNotificationQuery = NotificationScope & {
  page?: number
  limit?: number

  state?: EventNotificationState
}

export type EventNotificationList = {
  items: EventNotification[]

  total: number
  unreadCount: number

  page: number
  limit: number

  state: EventNotificationState
}

export type MarkEventNotificationReadResponse =
  EventNotification & {
    alreadyRead: boolean
  }