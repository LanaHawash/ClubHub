import type {
  EventDeliveryMode,
  EventEligibility,
  EventStatus,
} from './events.types.ts'

import type {
  EventManagementAccess,
} from './eventCancellation.types.ts'

export type EventRevisionState =
  | 'DRAFT'
  | 'AWAITING_COLLABORATORS'
  | 'PENDING_APPROVAL'
  | 'APPLIED'
  | 'REJECTED'
  | 'SUPERSEDED'

export type EventRevisionCollaboratorStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'

export type EventRevisionApprovalStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUPERSEDED'

export type EventRevisionReviewerType =
  | 'SUPERVISOR'
  | 'DEANSHIP'

export type EventMaterialRevisionInput = {
  baseRevision: number

  startsAt: string
  endsAt: string | null

  deliveryMode: EventDeliveryMode

  location: string | null

  registrationDeadlineAt: string | null

  capacity: number | null

  issuesCertificate: boolean

  collaboratingClubIds: string[]
}

export type EventRevisionSnapshot = {
  eventId: string

  revision: number

  organizerClubId: string

  title: string
  description: string | null

  category: string | null

  startsAt: string | null
  endsAt: string | null

  startDate: string | null
  endDate: string | null

  deliveryMode: EventDeliveryMode | null

  location: string | null

  imageUrl: string | null

  registrationOpen: boolean

  registrationDeadlineAt: string | null

  capacity: number | null

 eligibility: EventEligibility

  eligibleFacultyIds: string[]
  eligibleMajorIds: string[]

  isFree: boolean

  memberFee: string
  nonMemberFee: string

  currency: string

  issuesCertificate: boolean

  collaboratingClubIds: string[]
}

export type EventRevisionCollaborator = {
  id: string

  revisionId: string

  clubId: string

  status: EventRevisionCollaboratorStatus

  acceptedById: string | null

  decidedAt: string | null

  decisionNote: string | null

  createdAt: string
  updatedAt: string
}

export type EventRevisionApproval = {
  id: string

  eventId: string

  eventRevisionId: string | null

  round: number
  revision: number

  reviewerKey: string

  reviewerType: EventRevisionReviewerType

  supervisorId: string | null
  reviewerAccountId: string | null

  coveredClubIds: string[]

  proposalSnapshot: EventRevisionSnapshot

  status: EventRevisionApprovalStatus

  note: string | null

  decidedAt: string | null
  supersededAt: string | null

  createdAt: string
  updatedAt: string
}

export type EventRevisionRecord = {
  id: string

  eventId: string

  baseRevision: number
  proposedRevision: number

  round: number

  state: EventRevisionState

  snapshot: EventRevisionSnapshot

  createdById: string

  createdAt: string
  updatedAt: string

  submittedAt: string | null
  resolvedAt: string | null

  note: string | null

  collaborators: EventRevisionCollaborator[]

  approvals: EventRevisionApproval[]
}

export type EventRevisionSummary = {
  id: string

  eventId: string

  baseRevision: number
  proposedRevision: number

  round: number

  state: EventRevisionState

  createdAt: string
  updatedAt: string

  submittedAt: string | null
  resolvedAt: string | null

  note: string | null

  collaborationSummary: {
    total: number
    accepted: number
    pending: number
    declined: number
  }

  approvalSummary: {
    total: number
    approved: number
    pending: number
  }
}

export type EventRevisionQuery = {
  page?: number
  limit?: number
}

export type EventRevisionList = {
  eventId: string

  items: EventRevisionSummary[]

  total: number
  page: number
  limit: number
}

export type ActiveEventRevision = {
  eventId: string

  currentRevision: number

  activeRevision: EventRevisionSummary | null
}

export type EventRevisionDetails = {
  event: {
    id: string
    title: string

    status: EventStatus
    revision: number

    startsAt: string | null
    endsAt: string | null

    registrationFrozenAt: string | null
  }

  access: EventManagementAccess

  revision: EventRevisionRecord
}

export type EventRevisionCollaborationDecision =
  | 'ACCEPT'
  | 'DECLINE'

export type EventRevisionReviewDecision =
  | 'APPROVE'
  | 'REJECT'

export type EventRevisionDecisionResponse = {
  revision: EventRevisionRecord

  alreadyDecided: boolean
}

export type WithdrawEventRevisionResponse = {
  revision: EventRevisionRecord

  alreadyWithdrawn: boolean
}

export type UpdatePublishedEventMinorInput = {
  expectedRevision: number

  expectedUpdatedAt: string

  title?: string

  description?: string

  imageUrl?: string | null
}

export type PendingEventRevisionDecision = {
  eventId: string

  revisionId: string

  eventTitle: string

  proposedRevision: number

  baseRevision: number

  round: number

  kind: 'COLLABORATION' | 'APPROVAL'

  clubId: string | null

  submittedAt: string | null
}

export type PendingEventRevisionDecisionList = {
  items: PendingEventRevisionDecision[]

  total: number

  page: number

  limit: number
}