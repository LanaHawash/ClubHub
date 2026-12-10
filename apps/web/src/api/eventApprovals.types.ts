import type {
  EventAcademicOption,
  EventApprovalStatus,
  EventClubSummary,
  EventCollaborationStatus,
  EventDeliveryMode,
  EventEligibility,
  EventReviewerType,
  EventStatus,
} from './events.types.ts'

export type ReviewEvent = {
  id: string

  title: string
  description: string
  category: string

  status: EventStatus
  revision: number
  approvalRound: number

  club: EventClubSummary

  collaborators: {
    club: EventClubSummary
    status: EventCollaborationStatus
    acceptedRevision: number | null
  }[]

  startsAt: string | null
  endsAt: string | null

  startDate: string | null
  endDate: string | null

  deliveryMode: EventDeliveryMode | null
  location: string | null
  meetingLink: string | null
  imageUrl: string | null

  registrationOpen: boolean
  registrationDeadlineAt: string | null
  capacity: number | null

  eligibility: EventEligibility

  eligibleFaculties: EventAcademicOption[]
  eligibleMajors: EventAcademicOption[]

  isFree: boolean
  memberFee: string
  nonMemberFee: string
  currency: 'ILS'

  issuesCertificate: boolean

  submittedAt: string | null
  publishedAt: string | null
}

export type PendingEventApproval = {
  approvalId: string

  expectedRevision: number
  expectedRound: number

  reviewerType: EventReviewerType

  coveredClubIds: string[]

  blockers: string[]

  canApprove: boolean
  canReject: boolean

  event: ReviewEvent
}

export type StaffApprovalDecision = {
  id: string

  eventId: string

  round: number
  revision: number

  reviewerType: EventReviewerType

  coveredClubIds: string[]

  proposalSnapshot: Record<string, unknown> | null

  status: 'APPROVED' | 'REJECTED'

  note: string | null

  decidedAt: string
  supersededAt: string | null

  event: {
    id: string
    status: EventStatus
    revision: number
    approvalRound: number
  }

  isCurrent: boolean
}

export type StaffApprovalQuery = {
  page?: number
  limit?: number
}

export type StaffApprovalHistoryQuery =
  StaffApprovalQuery & {
    status?: EventApprovalStatus
  }

export type ApproveEventInput = {
  expectedRevision: number
  expectedRound: number

  note?: string | null
}

export type RejectEventInput = {
  expectedRevision: number
  expectedRound: number

  note: string
}