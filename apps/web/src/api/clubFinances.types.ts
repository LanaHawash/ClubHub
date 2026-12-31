import type {
  EventFinancialTotals,
} from './eventFinances.types.ts'

export type ClubEventFinancialItem =
  EventFinancialTotals & {
    eventId: string
    title: string
    status: 'PUBLISHED' | 'CANCELLED'
    startsAt: string | null
    endsAt: string | null
    expensesFiledAt: string | null
    financialOwnership: 'PRIMARY'
  }

export type ClubEventFinancialReport =
  EventFinancialTotals & {
    realizedAmountsBasis: 'SELECTED_REPORTING_YEAR'
    outstandingAmountsBasis: 'CURRENT_STATE'
    outstandingAmountsCheckedAt: string
    eventCount: number
    items: ClubEventFinancialItem[]
    financialOwnership: 'PRIMARY_ONLY'
  }

export type FinanceAmountCount = {
  amount: string
  count: number
}

export type ConfirmedMembershipPayment = {
  paymentId: string
  referenceKey: string
  applicationId: string

  applicationKind:
    | 'ORDINARY'
    | 'BOARD_ONBOARDING'

  feeType:
    | 'FIRST_TIME'
    | 'RENEWAL'

  student: {
    id: string
    fullName: string
    universityId: string
    email: string
  }

  amount: string
  currency: string

  method:
    | 'IN_PERSON'
    | 'ONLINE'

  provider:
    | 'MANUAL'
    | 'SIMULATED'
    | 'REAL_GATEWAY'

  status: 'CONFIRMED'

  createdAt: string
  confirmedAt: string | null

  confirmedBy: {
    role: string
    fullName: string | null
  } | null
}

/** What a club holds from all years, whichever year the report is about. */
export type ClubTreasury = {
  amount: string
  earlierYears: string
  currentYear: string
  currency: string
}

export type ClubFinancesResponse = {
  clubId: string
  checkedAt: string
  currency: string

  reportingPeriod: {
    year: number
    currentYear: number
    startsAt: string
    endsAt: string
    timezone: string
  }

  income: {
    membership: string
    eventGross: string
eventCompletedRefunds: string
eventNet: string
totalRecognized: string
    confirmedPayments: number

    firstTime: string
    renewal: string

    ordinary: string
    boardNomination: string

    cash: string
    online: string

    cashByAuthority: {
      deanship: string
      clubAdministrator: string
      other: string
    }

    confirmedToday: FinanceAmountCount
  }

  current: {
    activeMembers: number
    pendingApplicationCount: number
    refundRequiredCount: number

    pendingCash: FinanceAmountCount & {
      ordinary: FinanceAmountCount
      boardNomination: FinanceAmountCount
    }
  }

  events: ClubEventFinancialReport

balance: {
  membershipIncome: string
  eventGrossRevenue: string
  completedEventRefunds: string
  eventExpenses: string
  amount: string
  outstandingEventRefunds: string
  amountAfterEventLiabilities: string

  amountAfterEventLiabilitiesBasis:
    'REPORTING_YEAR_BALANCE_MINUS_CURRENT_EVENT_LIABILITIES'

  currency: string
}

treasury: ClubTreasury

reportingYear: number

realizedAmountsBasis:
  'SELECTED_REPORTING_YEAR'

outstandingLiabilitiesBasis:
  'CURRENT_STATE'

liabilitiesCheckedAt: string

isHistoricalYearEndSnapshot: false

  future: {
    eventIncome: string | null
    expenses: string | null
    budgetRemaining: string | null
  }

  history: ConfirmedMembershipPayment[]
}