import type { Prisma } from '../../generated/prisma/client';
import { aggregateClubEventFinances } from './club-event-financial-aggregation';

describe('club financial aggregation logical Prisma operations', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const period = {
    startsAt: new Date('2025-01-01Z'),
    endsAt: new Date('2026-01-01Z'),
  };

  it.each([0, 1, 10, 50, 100, 500])(
    'uses a fixed query budget for %i events',
    async (count) => {
      const events = Array.from({ length: count }, (_, index) => ({
        id: `event-${index}`,
        title: `Event ${index}`,
        status: 'PUBLISHED',
        startsAt: now,
        endsAt: null,
        expensesFiledAt: null,
      }));
      const queries = {
        'event.findMany': jest.fn().mockResolvedValue(events),
        'payment.findMany': jest.fn().mockResolvedValue([]),
        'eventRefund.findMany': jest.fn().mockResolvedValue([]),
        'eventRegistration.findMany': jest.fn().mockResolvedValue([]),
        'paymentAttempt.findMany': jest.fn().mockResolvedValue([]),
        'eventExpense.groupBy': jest.fn().mockResolvedValue([]),
      };
      const tx = {
        event: { findMany: queries['event.findMany'] },
        payment: { findMany: queries['payment.findMany'] },
        eventRefund: { findMany: queries['eventRefund.findMany'] },
        eventRegistration: { findMany: queries['eventRegistration.findMany'] },
        paymentAttempt: { findMany: queries['paymentAttempt.findMany'] },
        eventExpense: { groupBy: queries['eventExpense.groupBy'] },
      } as unknown as Prisma.TransactionClient;

      const result = await aggregateClubEventFinances(
        tx,
        'primary-club',
        now,
        period,
      );
      const ids = events.map((event) => event.id);
      expect(result.eventCount).toBe(count);
      expect(result.items.map((item) => item.eventId)).toEqual(ids);
      expect(
        Object.values(queries).reduce(
          (sum, query) => sum + query.mock.calls.length,
          0,
        ),
      ).toBe(count === 0 ? 1 : 6);
      expect(queries['event.findMany']).toHaveBeenCalledTimes(1);
      expect(queries['event.findMany']).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            clubId: 'primary-club',
            status: { in: ['PUBLISHED', 'CANCELLED'] },
          },
          orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
        }),
      );
      for (const [method, query] of Object.entries(queries)) {
        if (method !== 'event.findMany') {
          expect(query).toHaveBeenCalledTimes(count === 0 ? 0 : 1);
        }
      }
      if (count === 0) {
        expect(
          Object.values(result.totals).map((total) => total.toString()),
        ).toEqual(Array(10).fill('0'));
        return;
      }

      const eventId = { in: ids };
      expect(
        queries['payment.findMany'].mock.calls[0][0].where.eventRegistration,
      ).toEqual({ eventId });
      expect(
        queries['eventRefund.findMany'].mock.calls[0][0].where.registration,
      ).toEqual({ eventId });
      expect(
        queries['eventRegistration.findMany'].mock.calls[0][0].where.eventId,
      ).toEqual(eventId);
      expect(
        queries['paymentAttempt.findMany'].mock.calls[0][0].where.payment
          .eventRegistration,
      ).toEqual({ eventId });
      expect(queries['eventExpense.groupBy']).toHaveBeenCalledWith({
        by: ['eventId'],
        where: {
          eventId,
          currency: 'ILS',
          removedAt: null,
          createdAt: {
            gte: period.startsAt,
            lt: period.endsAt,
            lte: now,
          },
        },
        _sum: { amount: true },
      });
    },
  );
});
