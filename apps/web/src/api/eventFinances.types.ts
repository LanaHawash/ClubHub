import type {
  EventManagementAccess,
} from './eventCancellation.types.ts'

export type EventExpenseWindowState =
  | 'UNAVAILABLE'
  | 'NOT_OPEN'
  | 'OPEN'
  | 'FILED'
  | 'CLOSED'

export type EventExpenseWindow = {
  state: EventExpenseWindowState

  opensAt: string | null

  closesAt: string | null

  filedAt: string | null

  canManageExpenses: boolean

  canFileExpenses: boolean
}

export type EventFinancialTotals = {
  currency: string

  grossRevenue: string

  cashRevenue: string

  onlineRevenue: string

  completedRefunds: string

  refundDue: string

  expiredRefundAmount: string

  pendingAmount: string

  pendingAmountBasis:
    'OUTSTANDING_REGISTRATION_QUOTES'

  pendingAmountIsImmediatelyCollectible: false

  expenses: string

  netRevenue: string

  netContribution: string

  netRevenueAfterLiabilities: string

  netContributionAfterLiabilities: string
}

export type EventFinancialSummary =
  EventFinancialTotals & {
    eventId: string

    primaryClubId: string

    title: string

    access: EventManagementAccess

    informationalOnly: boolean

    checkedAt: string

    expenseWindow: EventExpenseWindow

    expensesFiledByAccountId: string | null
  }

export type EventExpense = {
  id: string

  eventId: string

  label: string

  amount: string

  currency: string

  createdAt: string

  updatedAt: string

  removedAt: string | null

  createdById?: string

  updatedById?: string | null
}

export type EventExpenseList = {
  eventId: string

  snapshot: string

  access: EventManagementAccess

  currency: string

  total: string

  count: number

  expenseWindow: EventExpenseWindow

  items: EventExpense[]
}

export type CreateEventExpenseInput = {
  label: string

  amount: string
}

export type UpdateEventExpenseInput =
  | {
      label: string

      amount?: string
    }
  | {
      label?: string

      amount: string
    }