import type {
  MembershipFeeType,
} from './membership.types'

export type PendingCashPayment = {
  paymentId: string

  applicationId: string

  student: {
    id: string
    universityId: string
    fullName: string
    email: string
  }

  feeType: MembershipFeeType

  amount: string

  currency: string

  method: 'IN_PERSON'

  status: 'AWAITING_CASH'

  submittedAt: string

  paymentDeadlineAt: string

  paymentSelectedAt: string
}

export type PendingCashPaymentsResponse = {
  clubId: string

  total: number

  payments: PendingCashPayment[]
}
export type PendingBoardCashPayment = Omit<
  PendingCashPayment,
  'submittedAt'
> & {
  nominationId: string

  position: string

  proposedStartDate: string

  proposedEndDate: string

  nominatedAt: string
}

export type PendingBoardCashPaymentsResponse = {
  clubId: string

  total: number

  payments: PendingBoardCashPayment[]
}