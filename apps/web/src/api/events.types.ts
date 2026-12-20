import type {
  EventAvailability,
  EventRegistrationTier,
  OwnRegistrationSummary,
  StudentEventEligibilityReason,
} from './eventRegistrations.types.ts'

import type {
  EventCertificateConfiguration,
} from './eventCertificateConfiguration.types.ts'

export type EventStatus =
  | 'DRAFT'
  | 'AWAITING_COLLABORATORS'
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'PUBLISHED'
  | 'CANCELLED'

export type EventDeliveryMode =
  | 'IN_PERSON'
  | 'ONLINE'

export type EventEligibility =
  | 'ALL_STUDENTS'
  | 'CLUB_MEMBERS'
export type EventRegistrationState =
  | 'NOT_REQUIRED'
  | 'OPEN'
  | 'CLOSED'
  | 'UNAVAILABLE'
  | 'FROZEN'
  | 'FULL'

export type EventPeriod =
  | 'upcoming'
  | 'past'

export type EventCollaborationStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'

export type EventApprovalStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUPERSEDED'

export type EventReviewerType =
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type EventManagementRole =
  | 'ORGANIZER'
  | 'COLLABORATOR'
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type EventAcademicOption = {
  id: string
  name: string
}

export type EventClubSummary = {
  id: string
  name: string
  logoUrl: string | null
  classification?: string
  status?: string
  supervisor?: {
    id: string
    fullName: string
  } | null
}

export type EventContent = {
  title: string
  description?: string | null
  category?: string | null

  startsAt?: string | null
  endsAt?: string | null
  endDate?: string | null

  deliveryMode?: EventDeliveryMode | null
  location?: string | null
  meetingLink?: string | null
  imageUrl?: string | null

  registrationOpen: boolean
  registrationDeadlineAt?: string | null
  capacity?: number | null

  eligibility: EventEligibility
  eligibleFacultyIds: string[]
  eligibleMajorIds: string[]

  isFree: boolean
  memberFee: string
  nonMemberFee: string
  issuesCertificate: boolean
}

export type CreateEventInput = EventContent & {
  organizerClubId: string

  certificateConfiguration?: EventCertificateConfiguration
}

export type SaveEventInput = EventContent & {
  expectedRevision: number
}

export type EventPermissions = {
  canEdit: boolean
  canDelete: boolean
  canSubmit: boolean
  canRespond: boolean
  canUpdateMeetingLink: boolean
  canApprove: boolean
  canReject: boolean
}

export type EventCollaboration = {
  id: string
  clubId: string
  club: EventClubSummary

  status: EventCollaborationStatus
  acceptedRevision: number | null

  invitedByAccountId: string | null
  respondedByAccountId: string | null
  respondedAt: string | null
  responseNote: string | null
}

export type EventApproval = {
  id: string
  round: number
  revision: number

  reviewerKey: string
  reviewerType: EventReviewerType
  reviewerDisplayName?: string

  supervisorId: string | null
  reviewerAccountId: string | null

  coveredClubIds: string[]

  status: EventApprovalStatus
  note: string | null

  decidedAt: string | null
  supersededAt: string | null

  supervisor?: {
    id: string
    fullName: string
  } | null
}

export type EventApprovalSummary = {
  round: number
  required: number
  approved: number
  pending: number
  rejected: number
}

export type ManagementEvent = {
  id: string
  clubId: string
  club: EventClubSummary

  title: string
  description: string
  category: string

  status: EventStatus

  revision: number
  approvalRound: number

  startsAt: string | null
  endsAt: string | null

  startDate: string | null
  endDate: string | null

  startTime: string | null
  endTime: string | null

  deliveryMode: EventDeliveryMode | null
  location: string | null
  meetingLink: string | null
  imageUrl: string | null

  registrationOpen: boolean
  registrationDeadlineAt: string | null
  capacity: number | null
  confirmedAttendeeCount?: number | null

  eligibility: EventEligibility

  eligibleFacultyIds: string[]
  eligibleMajorIds: string[]

  eligibleFaculties: EventAcademicOption[]
  eligibleMajors: EventAcademicOption[]

  isFree: boolean
  memberFee: string
  nonMemberFee: string
  currency: 'ILS'

  issuesCertificate: boolean

  collaborators: EventCollaboration[]

  approvalSummary: EventApprovalSummary
  currentApprovals: EventApproval[]

  managementRole: EventManagementRole
  invitationStatus: EventCollaborationStatus | null

  permissions: EventPermissions

  blockers: string[]
  submissionErrors: string[]
legacyHistorical: boolean

registrationFrozenAt: string | null

cancelledAt: string | null
cancelledByAccountId: string | null
cancellationReason: string | null

expensesFiledAt: string | null
expensesFiledByAccountId: string | null

submittedAt: string | null
publishedAt: string | null

  createdAt: string
  updatedAt: string
}

export type PublicEvent = {
  id: string
  clubId: string
  club: EventClubSummary

  title: string
  description: string
  category: string

  status: 'PUBLISHED'

  collaborators: EventClubSummary[]

  startDate: string | null
  endDate: string | null

  startTime: string | null
  endTime: string | null

  startsAt: string | null
  endsAt: string | null

  deliveryMode: EventDeliveryMode | null
  location: string | null
  imageUrl: string | null
  sourceUrl: string | null

  registrationOpen: boolean
  registrationDeadline: string | null
  registrationDeadlineAt: string | null
  registrationState: EventRegistrationState

 capacity: number | null

  confirmedAttendeeCount: number

  remainingSeats: number | null

  seatsLeft: number | null

  frozen: boolean

  eligibility: EventEligibility

  eligibleFaculties: EventAcademicOption[]
  eligibleMajors: EventAcademicOption[]

  isFree: boolean
  memberFee: string
  nonMemberFee: string
  currency: 'ILS'

  issuesCertificate: boolean

  period: EventPeriod

  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

export type StudentEventQuote = {
  eventId: string

  eligible: boolean

  reasons: StudentEventEligibilityReason[]

  isMember: boolean

  isOrganizer: boolean

  tier: EventRegistrationTier | null

  amount: string | null

  currency: 'ILS'

  registrationState: EventRegistrationState

  canRegister: boolean

  availability: EventAvailability

  ownRegistration: OwnRegistrationSummary | null

  registeredRevision: number
}

export type EventPage<T> = {
  items: T[]
  total: number
  page: number
  limit: number
}

export type ManagementEventQuery = {
  page?: number
  limit?: number
  status?: EventStatus
}

export type PublicEventQuery = {
  period?: EventPeriod | 'all'
  category?: string
  clubId?: string
  from?: string
  to?: string
  page?: number
  limit?: number
}

export type EventInvitation = {
  id: string
  clubId: string

  status: EventCollaborationStatus
  acceptedRevision: number | null

  respondedAt: string | null
  responseNote: string | null

  createdAt: string
  updatedAt: string

  event: ManagementEvent
}

export type EventInvitationQuery = {
  page?: number
  limit?: number
  status?: EventCollaborationStatus
}

export type EventApprovalHistory = {
  eventId: string
  status: EventStatus

  revision: number
  approvalRound: number

  approvals: (
    EventApproval & {
      proposalSnapshot: Record<string, unknown> | null
      isCurrent: boolean
    }
  )[]
}

export type UpdateMeetingLinkInput = {
  expectedRevision: number
  expectedUpdatedAt: string
  meetingLink: string | null
}