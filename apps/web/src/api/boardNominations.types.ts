import type {
  BoardNominationStatus,
  MembershipApplicationStatus,
  MembershipFeeType,
  PaymentMethod,
  PaymentStatus,
} from './membership.types'

export type DeanshipBoardNomination = {
  id: string

  clubId: string
  studentId: string

  position: string

  proposedStartDate: string
  proposedEndDate: string

  nominatedAt: string
  deadlineAt: string

  status: BoardNominationStatus

  reason: string | null

  qualifiedAt: string | null
  expiredAt: string | null
  withdrawnAt: string | null

  student: {
    id: string
    universityId: string
    fullName: string
    email: string
  }

  application: {
    id: string

    status: MembershipApplicationStatus

    feeType: MembershipFeeType

    quotedAmount: string
    currency: string

    paymentDeadlineAt: string

    endReason: string | null

    payments: {
      id: string

      method: PaymentMethod
      status: PaymentStatus

      amount: string
      currency: string

      confirmedAt: string | null

      attempts: {
        id: string
        status: string
        initiatedAt: string
        nominalDeadlineAt: string
      }[]
    }[]
  } | null

  boardAppointment: {
    id: string
    position: string
    startDate: string
    endDate: string | null
    endedAt: string | null
  } | null
}

export type DeanshipBoardNominationsResponse = {
  clubId: string
  total: number
  nominations: DeanshipBoardNomination[]
}