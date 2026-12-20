import type { EventDeliveryMode, EventStatus } from './events.types.ts'
import type {
  EventParticipationType,
  EventRegistrationEndReason,
  EventRegistrationStatus,
  EventWithdrawalKind,
  EventWithdrawalStatus,
} from './eventRegistrations.types.ts'
import type { EditorEventCategory as EventCategory } from '../utils/eventEditorForm.ts'

export type StudentEventActivityQuery = {
  page?: number
  limit?: number
  category?: EventCategory
  from?: string
  to?: string
}

export type EventRegistrationHistoryKind =
  | 'CREATED'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'CONVERTED'
  | 'REVOKED'

export type ActivityHistoricalEventSource =
  | 'APPLIED_REVISION'
  | 'APPROVED_PUBLICATION'
  | 'CERTIFICATE'

export type ActivityAttendanceState =
  | 'NOT_APPLICABLE'
  | 'INELIGIBLE'
  | 'NOT_RECORDED'
  | 'PRESENT'
  | 'ABSENT'

export type ActivitySchedule = {
  startsAt: string | null
  endsAt: string | null
  startDate: string | null
  endDate: string | null
}

export type ActivityEvent = ActivitySchedule & {
  id: string
  title: string
  category: EventCategory
  status: EventStatus
  revision: number
  deliveryMode: EventDeliveryMode | null
  issuesCertificate: boolean
  cancelledAt: string | null
  effectiveEndAt: string | null

  primaryClub: {
    id: string
    name: string
  }
}

export type ActivityRegistration = {
  id: string
  generation: number
  status: EventRegistrationStatus
  participationType: EventParticipationType
  registeredRevision: number | null
  registeredAt: string
  confirmedAt: string | null
  cancelledAt: string | null
  endReason: EventRegistrationEndReason | null
}

export type ActivityAttendance = {
  state: ActivityAttendanceState
  finalized: boolean
  generation: number | null
  eventRevision: number | null
  participationType: EventParticipationType | null
  markedAt: string | null
}

export type ActivityCertificate = {
  id: string
  certificateNumber: string
  issuedAt: string
  generation: number
  participationType: EventParticipationType
  eventRevision: number
}

export type ActivityTransition = {
  generation: number
  revision: number
  kind: EventRegistrationHistoryKind
  occurredAt: string

  participationType: EventParticipationType | null
  status: EventRegistrationStatus | null
  registeredRevision: number | null

  registeredAt: string | null
  confirmedAt: string | null
  cancelledAt: string | null

  endReason: EventRegistrationEndReason | null
}

export type ActivityWithdrawal = {
  generation: number
  kind: EventWithdrawalKind
  status: EventWithdrawalStatus
  requestedAt: string
  decidedAt: string | null
  completedAt: string | null
}

export type ActivityHistoricalEvent = ActivitySchedule & {
  revision: number
  title: string
  category: EventCategory

  source: ActivityHistoricalEventSource
}

export type StudentEventActivityItem = {
  event: ActivityEvent

  registration: ActivityRegistration

  attendance: ActivityAttendance

  certificate: ActivityCertificate | null

  history: ActivityTransition[]

  withdrawals: ActivityWithdrawal[]

  historicalEvents: ActivityHistoricalEvent[]
}

export type StudentEventActivityResponse = {
  items: StudentEventActivityItem[]

  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}
