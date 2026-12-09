import {
  Prisma,
} from '../../generated/prisma/client';

export interface EventFinancialTotals {
  grossRevenue: Prisma.Decimal;

  completedRefunds: Prisma.Decimal;

  refundDue: Prisma.Decimal;

  expiredRefundAmount: Prisma.Decimal;

  pendingAmount: Prisma.Decimal;

  expenses: Prisma.Decimal;

  netRevenue: Prisma.Decimal;

  netContribution: Prisma.Decimal;

  netRevenueAfterLiabilities: Prisma.Decimal;

  netContributionAfterLiabilities: Prisma.Decimal;

}

export function createEmptyEventFinancialTotals():
  EventFinancialTotals {
  return {
    grossRevenue:
      new Prisma.Decimal(0),

    completedRefunds:
      new Prisma.Decimal(0),

    refundDue:
      new Prisma.Decimal(0),

    expiredRefundAmount:
      new Prisma.Decimal(0),

    pendingAmount:
      new Prisma.Decimal(0),

    expenses:
      new Prisma.Decimal(0),

    netRevenue:
      new Prisma.Decimal(0),

    netContribution:
      new Prisma.Decimal(0),
      netRevenueAfterLiabilities:
      new Prisma.Decimal(0),

    netContributionAfterLiabilities:
    new Prisma.Decimal(0),
  };
}

export function finalizeEventFinancialTotals(
  totals: EventFinancialTotals,
): EventFinancialTotals {
  const netRevenue =
    totals.grossRevenue.minus(
      totals.completedRefunds,
    );

  const netContribution =
    netRevenue.minus(
      totals.expenses,
    );

  const netRevenueAfterLiabilities =
    netRevenue.minus(
      totals.refundDue,
    );

  const netContributionAfterLiabilities =
    netContribution.minus(
      totals.refundDue,
    );

  return {
    ...totals,

    netRevenue,

    netContribution,

    netRevenueAfterLiabilities,

    netContributionAfterLiabilities,
  };
}

export function combineEventFinancialTotals(
  values: EventFinancialTotals[],
): EventFinancialTotals {
  const combined =
    createEmptyEventFinancialTotals();

  for (const value of values) {
    combined.grossRevenue =
      combined.grossRevenue.plus(
        value.grossRevenue,
      );

    combined.completedRefunds =
      combined.completedRefunds.plus(
        value.completedRefunds,
      );

    combined.refundDue =
      combined.refundDue.plus(
        value.refundDue,
      );

    combined.expiredRefundAmount =
      combined.expiredRefundAmount.plus(
        value.expiredRefundAmount,
      );

    combined.pendingAmount =
      combined.pendingAmount.plus(
        value.pendingAmount,
      );

    combined.expenses =
      combined.expenses.plus(
        value.expenses,
      );
  }

  return finalizeEventFinancialTotals(
    combined,
  );
}

export function serializeEventFinancialTotals(
  totals: EventFinancialTotals,
) {
  return {
    currency: 'ILS',

    grossRevenue:
      totals.grossRevenue.toFixed(2),

    completedRefunds:
      totals.completedRefunds.toFixed(2),

    refundDue:
      totals.refundDue.toFixed(2),

    expiredRefundAmount:
      totals.expiredRefundAmount.toFixed(2),

    pendingAmount:
      totals.pendingAmount.toFixed(2),

     pendingAmountBasis:
        'OUTSTANDING_REGISTRATION_QUOTES' as const,

        pendingAmountIsImmediatelyCollectible:
        false,

    expenses:
      totals.expenses.toFixed(2),

    netRevenue:
      totals.netRevenue.toFixed(2),

    netContribution:
      totals.netContribution.toFixed(2),
      netRevenueAfterLiabilities:
  totals.netRevenueAfterLiabilities.toFixed(2),

netContributionAfterLiabilities:
  totals.netContributionAfterLiabilities.toFixed(2),
  };
}