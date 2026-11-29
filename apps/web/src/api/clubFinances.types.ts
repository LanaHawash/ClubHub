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

  future: {
    eventIncome: string | null
    expenses: string | null
    budgetRemaining: string | null
  }

  history: ConfirmedMembershipPayment[]
}