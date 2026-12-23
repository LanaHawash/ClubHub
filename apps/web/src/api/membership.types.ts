export type MembershipAction =
  | 'APPLY'
  | 'RENEW'
  | 'CONTINUE_PAYMENT'
  | 'AWAITING_CASH'
  | 'PAYMENT_PROCESSING'
  | 'ACTIVE_MEMBER'
  | 'REGISTRATION_CLOSED'
  | 'INELIGIBLE'

export type MembershipApplicationKind =
  | 'ORDINARY'
  | 'BOARD_ONBOARDING'

export type MembershipFeeType =
  | 'FIRST_TIME'
  | 'RENEWAL'

export type MembershipApplicationStatus =
  | 'PENDING_PAYMENT'
  | 'PAYMENT_PROCESSING'
  | 'PAID'
  | 'EXPIRED'
  | 'CANCELED'

export type PaymentMethod =
  | 'IN_PERSON'
  | 'ONLINE'

export type PaymentStatus =
  | 'AWAITING_CASH'
  | 'PROCESSING'
  | 'CONFIRMED'
  | 'FAILED'
  | 'EXPIRED'
  | 'REFUND_REQUIRED'
  | 'REFUNDED'

export type BoardNominationStatus =
  | 'PENDING_PAYMENT'
  | 'PAYMENT_PROCESSING'
  | 'QUALIFIED'
  | 'EXPIRED'
  | 'WITHDRAWN'

export type PendingMembershipApplication = {
  id: string
  kind: MembershipApplicationKind

  status:
    | 'PENDING_PAYMENT'
    | 'PAYMENT_PROCESSING'

  feeType: MembershipFeeType

  quotedAmount: string
  currency: string
  feeVersionId: string

  submittedAt: string
  paymentDeadlineAt: string
  processingGraceEndsAt: string | null

  nominalDeadlinePassed: boolean

  paymentId: string | null
  paymentMethod: PaymentMethod | null
  paymentStatus: PaymentStatus | null
}

export type PendingBoardNomination = {
  id: string
  position: string
  status: BoardNominationStatus

  proposedStartDate: string
  proposedEndDate: string

  deadlineAt: string
}

export type ActiveMembership = {
  id: string
  membershipNumber: string
  activatedAt: string
  expiresAt: string
}

export type CreatedMembershipApplication = {
  id: string
  clubId: string
  studentId: string

  kind: MembershipApplicationKind
  status: MembershipApplicationStatus

  boardNominationId: string | null

  feeType: MembershipFeeType
  quotedAmount: string
  currency: string
  feeVersionId: string

  submittedAt: string
  paymentDeadlineAt: string
  originalDeadlineAt: string

  processingGraceEndsAt: string | null
}

export type CreateMembershipApplicationResponse = {
  application: CreatedMembershipApplication
}
export type CashPaymentResponse = {
  payment: {
    id: string

    membershipApplicationId: string

    method: 'IN_PERSON'

    provider: 'MANUAL'

    status: 'AWAITING_CASH'

    amount: string

    currency: string

    createdAt: string
  }

  applicationStatus: MembershipApplicationStatus
}
export type PaymentAttemptStatus =
  | 'INITIATED'
  | 'PROCESSING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'EXPIRED'
  | 'UNKNOWN'
  | 'LATE_SUCCESS_REFUND_REQUIRED'
  | 'REFUNDED'

export type OnlinePaymentResponse = {
  applicationStatus: MembershipApplicationStatus

  payment: {
    id: string
    membershipApplicationId: string
    method: 'ONLINE'
    provider: 'SIMULATED' | 'REAL_GATEWAY'
    status: PaymentStatus
    amount: string
    currency: string
  }

  attempt: {
    id: string
    status: PaymentAttemptStatus
    initiatedAt: string
    nominalDeadlineAt: string
    processingGraceEndsAt: string
  }

  existingAttempt: boolean
}

export type MembershipCheckout = {
  applicationId: string
  clubId: string
  clubName: string

  kind: MembershipApplicationKind
  feeType: MembershipFeeType

  amount: string
  currency: string

  paymentDeadlineAt: string
}
export type MembershipPaymentHistoryItem = {
  id: string
  method: PaymentMethod
  status: PaymentStatus
  amount: string
  currency: string
  confirmedAt: string | null
  attempts: { id: string; status: PaymentAttemptStatus; initiatedAt?: string; resolvedAt?: string | null }[]
}

export type ApplicationStatusResponse = {
  paymentHistory?: MembershipPaymentHistoryItem[]
  checkedAt: string

  application: {
    id: string

    kind: MembershipApplicationKind

    status: MembershipApplicationStatus

    feeType: MembershipFeeType

    quotedAmount: string

    currency: string

    submittedAt: string

    paymentDeadlineAt: string

    processingGraceEndsAt: string | null

    paidAt: string | null

    endReason: string | null
  }

  club: {
    id: string
    name: string
  }

  payment: {
    id: string

    method: PaymentMethod

    provider:
      | 'MANUAL'
      | 'SIMULATED'
      | 'REAL_GATEWAY'

    status: PaymentStatus

    amount: string

    currency: string

    confirmedAt: string | null
  } | null

  attempt: {
    id: string

    status: PaymentAttemptStatus

    initiatedAt: string

    nominalDeadlineAt: string

    processingGraceEndsAt: string
  } | null

  membership: ActiveMembership | null

  nomination: {
    id: string

    position: string

    status: BoardNominationStatus

    deadlineAt: string

    qualifiedAt: string | null

    boardAppointmentId: string | null
  } | null

  canRetry: boolean
}
export type MembershipCardStatus =
  | 'ACTIVE'
  | 'EXPIRED'
  | 'UPCOMING'

export type MembershipClub = {
  id: string

  name: string

  classification:
    | 'GENERAL'
    | 'FACULTY_BASED'
    | 'MAJOR_BASED'

  status:
    | 'ACTIVE'
    | 'ARCHIVED'
}

export type MembershipCardStudent = {
  fullName: string

  profilePhotoUrl: string | null
}

export type StudentMembership = {
  id: string

  clubId: string

  membershipNumber: string

  activatedAt: string

  expiresAt: string

  status: MembershipCardStatus

  club: MembershipClub
}

export type StudentMembershipApplication = {
  paymentHistory?: MembershipPaymentHistoryItem[]
  id: string

  clubId: string

  kind: MembershipApplicationKind

  status: MembershipApplicationStatus

  feeType: MembershipFeeType

  quotedAmount: string

  currency: string

  submittedAt: string

  paymentDeadlineAt: string

  processingGraceEndsAt: string | null

  paidAt: string | null

  endReason: string | null

  club: MembershipClub

  payment: {
    id: string

    method: PaymentMethod

    status: PaymentStatus

    amount: string

    currency: string

    confirmedAt: string | null

    latestAttempt: {
      id: string

      status: PaymentAttemptStatus
    } | null
  } | null
}

export type StudentMembershipsResponse = {
  checkedAt: string

  student: MembershipCardStudent

  memberships: StudentMembership[]

  applications: StudentMembershipApplication[]

  stats: {
    activeMemberships: number

    pendingApplications: number
  }
}
export type StudentBoardNomination = {
  id: string

  club: {
    id: string
    name: string
    status: 'ACTIVE' | 'ARCHIVED'
    logoUrl: string | null
  }

  position: string

  proposedStartDate: string
  proposedEndDate: string

  nominatedAt: string
  deadlineAt: string

  status: BoardNominationStatus

  reason:
    | 'NO_MEMBERSHIP'
    | 'INSUFFICIENT_COVERAGE'

  qualifiedAt: string | null
  expiredAt: string | null
  withdrawnAt: string | null

  boardAppointment: {
    id: string
    position: string
    startDate: string
    endDate: string | null
    endedAt: string | null
  } | null

  application: {
    id: string
    kind: MembershipApplicationKind
    status: MembershipApplicationStatus
    feeType: MembershipFeeType

    quotedAmount: string
    currency: string

    paymentDeadlineAt: string

    endReason: string | null

    payment: {
      id: string
      method: PaymentMethod
      status: PaymentStatus
      amount: string
      currency: string
      confirmedAt: string | null

      attempt: {
        id: string
        status: PaymentAttemptStatus
        initiatedAt: string
        nominalDeadlineAt: string
      } | null
    } | null
  } | null
}

export type StudentBoardNominationsResponse = {
  total: number
  nominations: StudentBoardNomination[]
}