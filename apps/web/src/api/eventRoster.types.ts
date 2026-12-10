import type {
  EventParticipationType,
  EventRegistrationStatus,
  EventPaymentStatus,
  EventRegistrationTier,
  EventRegistrationEndReason,
} from './eventRegistrations.types.ts'

import type {
  EventManagementAccess,
} from './eventCancellation.types.ts'

export type EventRosterQuery = {
  status?: EventRegistrationStatus

  participationType?: EventParticipationType

  search?: string

  page?: number
  limit?: number
}

export type EventRosterStudent = {
  fullName: string
  universityId: string

  major: {
    id: string
    name: string
  }
}

export type EventRosterSummary = {
  capacity: number | null

  confirmedAttendeeCount: number

  remainingSeats: number | null

  confirmedOrganizerCount: number

  pendingAttendeeCount: number

  totalConfirmedParticipants: number
}

export type EventRosterItem = {
  id: string

  participationType: EventParticipationType

  status: EventRegistrationStatus
  paymentStatus: EventPaymentStatus

  registeredAt: string

  confirmedAt: string | null
  cancelledAt: string | null

  endReason: EventRegistrationEndReason | null

  student: EventRosterStudent | null

  generation?: number

  tier?: EventRegistrationTier | null

  amountDue?: string

  currency?: string
}

export type EventRoster = {
  eventId: string

  access: EventManagementAccess

  canViewFinancialDetails: boolean

  summary: EventRosterSummary

  items: EventRosterItem[]

  total: number
  page: number
  limit: number
}
