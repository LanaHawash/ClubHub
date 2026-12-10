import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  aggregateMultipleEventFinancialTotals,
} from './event-financial-aggregation';

import type {
  EventFinancialPeriod,
} from './event-financial-aggregation';

import {
  combineEventFinancialTotals,
  createEmptyEventFinancialTotals,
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

  /*
   * Retrieve all event financial records
   * using one shared aggregation operation.
   *
   * Avoid five additional Prisma operations
   * for every individual event.
   */
  const totalsByEvent =
    await aggregateMultipleEventFinancialTotals(
      tx,

      events.map(event => event.id),

      now,

      period,
    );

  const eventTotals =
    events.map(event =>
      totalsByEvent.get(event.id) ??
      createEmptyEventFinancialTotals(),
    );

  const items =
    events.map((event, index) => ({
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
        eventTotals[index],
      ),
    }));

  return {
    totals:
      combineEventFinancialTotals(
        eventTotals,
      ),

    eventCount:
      events.length,

    items,
  };
}