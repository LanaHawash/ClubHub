import type { EventStatus } from './events.types.ts'

export type EventCancellationRequestKind =
  | 'RECOMMENDATION'
  | 'FORMAL'

export type EventCancellationRequestStatus =
  | 'REQUESTED'
  | 'FORWARDED'
  | 'DECLINED'
  | 'APPROVED'
  | 'SUPERSEDED'

export type EventManagementAccess =
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type EventCancellationRequest = {
  id: string
  eventId: string

  requesterAccountId: string
  requesterClubId: string | null

  kind: EventCancellationRequestKind
  status: EventCancellationRequestStatus

  reason: string

  organizerDecisionById: string | null
  organizerDecisionAt: string | null
  organizerDecisionNote: string | null

  deanshipDecisionById: string | null
  deanshipDecisionAt: string | null
  deanshipDecisionNote: string | null

  decisionNote: string | null

  createdAt: string
  updatedAt: string
}

export type EventCancellationSummary = {
  id: string
  title: string
  status: EventStatus
  revision: number

  startsAt: string | null
  endsAt: string | null

  cancelledAt: string | null
  cancellationReason: string | null
}

export type CancelledEvent =
  EventCancellationSummary & {
    clubId: string

    registrationOpen: boolean
    registrationFrozenAt: string | null

    cancelledByAccountId: string | null
  }

export type EventCancellationPermissions = {
  canRequestCancellation: boolean
  canDecideRecommendation: boolean
  canDecideCancellation: boolean
  canCancelDirectly: boolean
}

export type EventCancellationQuery = {
  page?: number
  limit?: number
}

export type EventCancellationList = {
  event: EventCancellationSummary

  access: EventManagementAccess

  permissions: EventCancellationPermissions

  page: number
  limit: number
  total: number

  items: EventCancellationRequest[]
}

export type CreateCancellationResponse = {
  request: EventCancellationRequest
  existingRequest: boolean
}

export type OrganizerCancellationDecision =
  | 'FORWARD'
  | 'DECLINE'

export type DeanshipCancellationDecision =
  | 'APPROVE'
  | 'DECLINE'

export type OrganizerCancellationDecisionResponse = {
  request: EventCancellationRequest
  alreadyDecided: boolean
}

export type DeanshipCancellationDecisionResponse = {
  request: EventCancellationRequest
  event: CancelledEvent

  alreadyDecided: boolean

  alreadyCancelled?: boolean
  cancelledRegistrations?: number
  outstandingRefunds?: number
}

export type DirectEventCancellationResponse = {
  event: CancelledEvent

  alreadyCancelled: boolean

  cancelledRegistrations?: number
  outstandingRefunds?: number
}