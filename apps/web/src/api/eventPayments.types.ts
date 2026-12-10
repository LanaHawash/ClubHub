import type {
  EventPaymentStatus,
  EventRegistrationStatus,
  EventWithdrawalStatus,
} from './eventRegistrations.types.ts'

import type {
  PaymentMethod,
  PaymentStatus,
  PaymentAttemptStatus,
} from './membership.types.ts'

export type {
  PaymentMethod,
  PaymentStatus,
  PaymentAttemptStatus,
} from './membership.types.ts'

export type PaymentProvider =
  | 'MANUAL'
  | 'SIMULATED'
  | 'REAL_GATEWAY'

export type EventPaymentInvalidationReason =
  | 'CAPACITY_FILLED'
  | 'EVENT_CANCELLED'
  | 'REGISTRATION_TERMINATED'

export type EventRefundReason =
  | 'VOLUNTARY'
  | 'EVENT_CANCELLED'
  | 'CAPACITY'
  | 'ORGANIZER_CONVERSION'
  | 'MATERIAL_CHANGE'
  | 'LATE_CAPTURE'

export type EventRefundStatus =
  | 'REQUIRED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED'

// COMMON PAYMENT RECORD

export type EventPayment = {
  id: string

  registrationId: string | null

  generation: number | null

  method: PaymentMethod

  status: PaymentStatus

  amount: string

  currency: string

  createdAt: string

  confirmedAt: string | null

  confirmedByAccountId: string | null
}

// STUDENT CASH PAYMENT

export type EventCashPaymentResponse = {
  payment: EventPayment

  registrationStatus:
    EventRegistrationStatus

  paymentDeadlineAt: string | null
}

// STUDENT ONLINE PAYMENT

export type EventOnlinePaymentResponse = {
  registrationId: string | null

  generation: number | null

  registrationStatus: 'PENDING_PAYMENT'

  paymentId: string

  attemptId: string

  graceEndsAt: string

  payment: {
    id: string

    method: PaymentMethod

    provider: PaymentProvider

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

    eventEffectiveDeadlineAt: string

    eventEffectiveGraceEndsAt: string

    invalidatedAt: string | null
  }

  existingAttempt: boolean
}

// PAYMENT HISTORY

export type EventPaymentHistoryAttempt = {
  id: string

  status: PaymentAttemptStatus

  initiatedAt: string

  nominalDeadlineAt: string

  graceEndsAt: string

  eventInvalidatedAt: string | null

  eventInvalidationReason:
    EventPaymentInvalidationReason | null

  resolvedAt: string | null

  createdAt: string
}

export type EventPaymentHistoryRefund = {
  id: string

  status: EventRefundStatus

  amount: string

  reason: EventRefundReason

  requestedAt: string

  completedAt: string | null
}

export type EventPaymentHistoryItem =
  EventPayment & {
    attempts: EventPaymentHistoryAttempt[]

    refund: EventPaymentHistoryRefund | null
  }

export type EventPaymentHistory = {
  registrationId: string

  generation: number

  registrationStatus:
    EventRegistrationStatus

  paymentStatus: EventPaymentStatus

  payments: EventPaymentHistoryItem[]
}

// ADMINISTRATOR CASH PAYMENT MANAGEMENT

export type EventPaymentStudent = {
  fullName: string

  universityId: string
}

export type PendingEventCashPayment = {
  paymentId: string

  registrationId: string

  generation: number

  student: EventPaymentStudent | null

  amount: string

  currency: string

  status: PaymentStatus

  paymentDeadlineAt: string | null

  selectedAt: string

  collectable: boolean

  blockingReason: string | null
}

export type PendingEventCashPayments = {
  eventId: string

  capacity: number | null

  confirmedAttendeeCount: number

  remainingSeats: number | null

  total: number

  payments: PendingEventCashPayment[]
}

export type ConfirmEventCashPaymentResponse = {
  payment: EventPayment

  registrationId: string

  registrationStatus:
    EventRegistrationStatus

  paymentStatus: EventPaymentStatus

  alreadyConfirmed: boolean

  refundRequired?: boolean

  refundId?: string
}

// REFUND MANAGEMENT

export type EventRefund = {
  id: string

  paymentId: string

  registrationId: string

  generation: number

  withdrawalRequestId: string | null

  student: EventPaymentStudent | null

  reason: EventRefundReason

  amount: string

  currency: string

  method: PaymentMethod

  status: EventRefundStatus

  requestedAt: string

  completedAt: string | null

  completedById: string | null

  registrationStatus:
    EventRegistrationStatus

  withdrawalStatus:
    EventWithdrawalStatus | null

  deadlineAt: string | null

  canConfirmCash: boolean
}

export type EventRefundQuery = {
  status?: EventRefundStatus

  method?: PaymentMethod

  page?: number

  limit?: number
}

export type EventRefundList = {
  eventId: string

  total: number

  page: number

  limit: number

  refunds: EventRefund[]
}

export type ConfirmEventCashRefundResponse = {
  refundId: string

  refundStatus: EventRefundStatus

  registrationId: string

  registrationStatus:
    EventRegistrationStatus

  paymentStatus?: EventPaymentStatus

  completedAt: string | null

  completedById: string | null

  alreadyCompleted: boolean
}

export type RetryEventOnlineRefundResponse = {
  refundId: string

  status: EventRefundStatus

  registrationId: string

  alreadyCompleted: boolean

  existingRefund: boolean
}