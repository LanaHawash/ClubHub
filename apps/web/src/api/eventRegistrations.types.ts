import type {
  EventClubSummary,
  EventDeliveryMode,
  EventPeriod,
  EventStatus,
} from './events.types.ts'

export type EventParticipationType =
  | 'ATTENDEE'
  | 'ORGANIZER'

export type EventRegistrationTier =
  | 'MEMBER'
  | 'NON_MEMBER'
  | 'ORGANIZER'

export type EventRegistrationStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'EXPIRED'


  export type EventPaymentStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'REFUNDED'


export type EventRegistrationEndReason =
  | 'PAYMENT_DEADLINE_EXPIRED'
  | 'STUDENT_CANCELLED'
  | 'CAPACITY_FILLED'
  | 'EVENT_CANCELLED'
  | 'ORGANIZER_REVOKED'
  | 'VOLUNTARY_WITHDRAWAL'
  | 'MATERIAL_CHANGE_WITHDRAWAL'

export type EventWithdrawalKind =
  | 'VOLUNTARY'
  | 'MATERIAL_CHANGE'

export type EventWithdrawalStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'COMPLETED'
  | 'SUPERSEDED'

export type EventRegistrationBlockReason =
  | 'EVENT_CANCELLED'
  | 'EVENT_NOT_OPEN'
  | 'EVENT_REVISION_PENDING'
  | 'REGISTRATION_DEADLINE_PASSED'
  | 'EVENT_FULL'

export type StudentEventEligibilityReason =
  | EventRegistrationBlockReason
  | 'ACADEMIC_RESTRICTION'
  | 'MEMBERSHIP_REQUIRED'
  | 'INACTIVE_ACCOUNT'
  | 'ORGANIZER_PARTICIPATION'

export type EventAvailability = {
  capacity: number | null

  confirmedAttendeeCount: number

  remainingSeats: number | null

  isFull: boolean

  frozen: boolean

  cutoffAt: string | null
}

export type PublicEventAvailability = {
  capacity: number | null

  confirmedAttendeeCount: number

  remainingSeats: number | null

  registrationState:
    | 'NOT_REQUIRED'
    | 'OPEN'
    | 'CLOSED'
    | 'UNAVAILABLE'
    | 'FROZEN'
    | 'FULL'

  frozen: boolean

  cutoffAt: string | null
}

type RegistrationFields = {
  id: string

  generation: number

  participationType: EventParticipationType

  status: EventRegistrationStatus

  paymentStatus: EventPaymentStatus

  amountDue: string

  currency: 'ILS'

  registeredRevision: number | null

  registeredAt: string

  confirmedAt: string | null

  cancelledAt: string | null

  paymentDeadlineAt: string | null

  endReason: EventRegistrationEndReason | null
}

export type OwnRegistrationSummary =
  RegistrationFields & {
    quotedTier: EventRegistrationTier | null

    organizerClubIds: unknown
  }

export type RegisteredEventSummary = {
  id: string

  title: string

  status: EventStatus

  startsAt: string | null

  endsAt: string | null

  deliveryMode: EventDeliveryMode | null

  imageUrl: string | null

  club: Pick<
    EventClubSummary,
    'id' | 'name' | 'logoUrl'
  >
}

export type EventWithdrawalSummary = {
  id: string

  kind: EventWithdrawalKind

  status: EventWithdrawalStatus

  requestedAt: string

  deadlineAt: string

  completedAt: string | null
}

export type EventRegistration =
  RegistrationFields & {
    eventId: string

    tier: EventRegistrationTier | null

    event: RegisteredEventSummary

    withdrawalSummary:
      EventWithdrawalSummary | null

    invitationAvailable: boolean

    canCancel: boolean

    canPay: boolean

    canRequestWithdrawal: boolean

    canRequestMaterialChangeWithdrawal: boolean

    materialChangeWithdrawalDeadlineAt:
      string | null
  }

type RegistrationPagination =
  | {
      page?: never
      limit?: never
    }
  | {
      page: number
      limit: number
    }

export type EventRegistrationQuery = {
  status?: EventRegistrationStatus

  participationType?: EventParticipationType

  period?: EventPeriod | 'all'
} & RegistrationPagination