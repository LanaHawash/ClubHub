import {
  Prisma,
} from '../../generated/prisma/client';

import {
  aggregateEventFinancialTotals,
} from './event-financial-aggregation';

import type {
  EventFinancialPeriod,
} from './event-financial-aggregation';

import {
  createEmptyEventFinancialTotals,
  finalizeEventFinancialTotals,
  serializeEventFinancialTotals,
} from './event-financial-totals';

export async function aggregateClubEventFinances(
  tx: Prisma.TransactionClient,

  clubId: string,

  now: Date,

  period?: EventFinancialPeriod,
) {
  /*
   * Financial ownership belongs exclusively
   * to Event.clubId, the primary organizer.
   */
  const events =
    await tx.event.findMany({
      where: {
        clubId,

        status: {
          in: [
            'PUBLISHED',
            'CANCELLED',
          ],
        },
      },

      select: {
        id: true,

        title: true,

        status: true,

        startsAt: true,

        endsAt: true,

        expensesFiledAt: true,
      },

      orderBy: [
        {
          startsAt: 'desc',
        },

        {
          id: 'asc',
        },
      ],
    });

  const combined =
    createEmptyEventFinancialTotals();

  const items = [];

  for (const event of events) {
    const totals =
      await aggregateEventFinancialTotals(
        tx,

        event.id,

        now,

        period,
      );

    combined.grossRevenue =
      combined.grossRevenue.plus(
        totals.grossRevenue,
      );

    combined.completedRefunds =
      combined.completedRefunds.plus(
        totals.completedRefunds,
      );

    combined.refundDue =
      combined.refundDue.plus(
        totals.refundDue,
      );

    combined.expiredRefundAmount =
      combined.expiredRefundAmount.plus(
        totals.expiredRefundAmount,
      );

    combined.pendingAmount =
      combined.pendingAmount.plus(
        totals.pendingAmount,
      );

    combined.expenses =
      combined.expenses.plus(
        totals.expenses,
      );

    items.push({
      eventId:
        event.id,

      title:
        event.title,

      status:
        event.status,

      startsAt:
        event.startsAt,

      endsAt:
        event.endsAt,

      expensesFiledAt:
        event.expensesFiledAt,

      financialOwnership:
        'PRIMARY' as const,

      ...serializeEventFinancialTotals(
        totals,
      ),
    });
  }

  return {
    totals:
      finalizeEventFinancialTotals(
        combined,
      ),

    eventCount:
      events.length,

    items,
  };
}