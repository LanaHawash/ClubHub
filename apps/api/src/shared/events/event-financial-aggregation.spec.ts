import { Prisma } from '../../generated/prisma/client';
import { aggregateMultipleEventFinancialTotals } from './event-financial-aggregation';

describe('batched event financial totals', () => {
  const now = new Date('2026-12-10T12:00:00Z');

  function mockTransaction() {
    const payment = { findMany: jest.fn().mockResolvedValue([]) };
    const eventExpense = { groupBy: jest.fn().mockResolvedValue([]) };
    const delegates = {
      payment,
      eventExpense,
      eventRefund: { findMany: jest.fn().mockResolvedValue([]) },
      eventRegistration: { findMany: jest.fn().mockResolvedValue([]) },
      paymentAttempt: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { tx: delegates as unknown as Prisma.TransactionClient, delegates };
  }

  it('returns an empty map without querying Prisma', async () => {
    const { tx, delegates } = mockTransaction();
    expect(await aggregateMultipleEventFinancialTotals(tx, [], now)).toEqual(
      new Map(),
    );
    for (const delegate of Object.values(delegates)) {
      for (const operation of Object.values(delegate)) {
        expect(operation).not.toHaveBeenCalled();
      }
    }
  });

  it('deduplicates request IDs and assigns exact Decimal totals to independent events', async () => {
    const { tx, delegates } = mockTransaction();
    delegates.payment.findMany.mockResolvedValue([
      {
        eventRegistration: { eventId: 'a' },
        method: 'IN_PERSON',
        amount: new Prisma.Decimal('0.10'),
        confirmedAt: now,
      },
      {
        eventRegistration: { eventId: 'b' },
        method: 'IN_PERSON',
        amount: new Prisma.Decimal('8.05'),
        confirmedAt: now,
      },
      {
        eventRegistration: { eventId: 'a' },
        method: 'IN_PERSON',
        amount: new Prisma.Decimal('0.20'),
        confirmedAt: now,
      },
    ]);
    delegates.eventExpense.groupBy.mockResolvedValue([
      { eventId: 'b', _sum: { amount: new Prisma.Decimal('2.04') } },
      { eventId: 'a', _sum: { amount: new Prisma.Decimal('0.09') } },
    ]);

    const totals = await aggregateMultipleEventFinancialTotals(
      tx,
      ['a', 'b', 'a', 'empty'],
      now,
    );
    expect([...totals.keys()]).toEqual(['a', 'b', 'empty']);
    expect(
      delegates.payment.findMany.mock.calls[0][0].where.eventRegistration,
    ).toEqual({ eventId: { in: ['a', 'b', 'empty'] } });
    expect(totals.get('a')).toMatchObject({
      grossRevenue: new Prisma.Decimal('0.30'),
      expenses: new Prisma.Decimal('0.09'),
      netContribution: new Prisma.Decimal('0.21'),
    });
    expect(totals.get('b')).toMatchObject({
      grossRevenue: new Prisma.Decimal('8.05'),
      expenses: new Prisma.Decimal('2.04'),
      netContribution: new Prisma.Decimal('6.01'),
    });
    expect(
      Object.values(totals.get('empty')!).map((total) => total.toString()),
    ).toEqual(Array(10).fill('0'));
  });
});
