import type {
  EventRegistrationStatus,
  EventPaymentStatus,
  EventRegistrationEndReason,
  EventWithdrawalKind,
  EventWithdrawalStatus,
} from './eventRegistrations.types.ts'

import type {
  PaymentMethod,
  EventRefundStatus,
  EventRefundReason,
} from './eventPayments.types.ts'

export type CancelRegistrationResponse = {
  id: string
  generation: number

  status: EventRegistrationStatus
  paymentStatus: EventPaymentStatus

  endReason: EventRegistrationEndReason | null
  cancelledAt: string | null
}

export type EventWithdrawalRequest = {
  id: string

  registrationId: string
  generation: number

  requestedById: string

  reason: string | null

  kind: EventWithdrawalKind
  status: EventWithdrawalStatus

  requestedAt: string
  deadlineAt: string

  decidedAt: string | null
  decidedById: string | null
  decisionNote: string | null

  completedAt: string | null

  revisionId: string | null

  createdAt: string
  updatedAt: string
}

export type WithdrawalRefundSummary = {
  id: string

  status: EventRefundStatus

  amount: string
  currency: string

  method: PaymentMethod

  completedAt: string | null
}

export type WithdrawalRefundRecord =
  WithdrawalRefundSummary & {
    paymentId: string
    registrationId: string

    generation: number

    withdrawalRequestId: string | null

    reason: EventRefundReason

    requestedAt: string
  }

export type MaterialChangeWithdrawalResponse = {
  withdrawal: EventWithdrawalRequest & {
    refunds: WithdrawalRefundRecord[]
  }

  registrationId: string
  registrationStatus: EventRegistrationStatus

  existingRequest: boolean
}

export type EventWithdrawalListItem =
  EventWithdrawalRequest & {
    registration: {
      id: string
      generation: number

      status: EventRegistrationStatus
      paymentStatus: EventPaymentStatus

      amountDue: string
      currency: string

      account: {
        universityStudent: {
          fullName: string
          universityId: string
        } | null
      }
    }

    refunds: WithdrawalRefundSummary[]
  }

export type EventWithdrawalQuery = {
  status?: EventWithdrawalStatus
  page?: number
  limit?: number
}

export type EventWithdrawalList = {
  eventId: string

  total: number
  page: number
  limit: number

  withdrawals: EventWithdrawalListItem[]
}

export type EventWithdrawalDecision =
  | 'APPROVE'
  | 'DECLINE'

export type EventWithdrawalDecisionResponse = {
  withdrawal: EventWithdrawalRequest

  refunds: WithdrawalRefundRecord[]

  alreadyDecided: boolean

  onlineRefundInitiation?: {
    attempted: true

    status: EventRefundStatus

    retryRequired: boolean
  }
}