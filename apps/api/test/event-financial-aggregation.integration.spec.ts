import { randomUUID } from 'node:crypto';
import type { Prisma } from '../src/generated/prisma/client';
import { aggregateClubEventFinances } from '../src/shared/events/club-event-financial-aggregation';
import {
  aggregateEventFinancialTotals,
  aggregateMultipleEventFinancialTotals,
} from '../src/shared/events/event-financial-aggregation';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import {
  referenceClubEventFinances,
  referenceEventFinancialTotals,
} from './helpers/event-financial-reference';
import { trackTestDatabaseResource } from './helpers/test-database-resource';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';

const now = new Date('2026-12-10T12:00:00Z');
const minutesFromNow = (minutes: number) =>
  new Date(now.getTime() + minutes * 60_000);
const period = {
  startsAt: new Date('2025-01-01T00:00:00Z'),
  endsAt: new Date('2026-01-01T00:00:00Z'),
};
const beforePeriod = new Date(period.startsAt.getTime() - 1);
const withinPeriod = new Date('2025-06-01T00:00:00Z');
const future = minutesFromNow(1);

type AttemptOverrides = Partial<Prisma.PaymentAttemptUncheckedCreateInput>;
type QuoteCase = {
  name: string;
  expected: string;
  event?: Partial<Prisma.EventUncheckedCreateInput>;
  registration?: Partial<Prisma.EventRegistrationUncheckedCreateInput>;
  attempt?: AttemptOverrides;
  paymentAmount?: string;
  historical?: boolean;
};

const quoteCases: QuoteCase[] = [
  { name: 'valid pending quote', expected: '12.34' },
  {
    name: 'expired payment deadline',
    expected: '0.00',
    registration: { paymentDeadlineAt: minutesFromNow(-1) },
  },
  {
    name: 'exact payment deadline',
    expected: '0.00',
    registration: { paymentDeadlineAt: now },
  },
  {
    name: 'valid processing grace and a failed retry',
    expected: '12.34',
    attempt: {},
  },
  {
    name: 'expired processing grace',
    expected: '0.00',
    attempt: { processingGraceEndsAt: minutesFromNow(-1) },
  },
  {
    name: 'exact processing grace cutoff',
    expected: '0.00',
    attempt: { processingGraceEndsAt: now },
  },
  {
    name: 'initiation at the effective payment deadline',
    expected: '0.00',
    attempt: {
      eventEffectiveDeadlineAt: minutesFromNow(-10),
      eventEffectiveGraceEndsAt: minutesFromNow(15),
    },
  },
  {
    name: 'effective grace shortened to the reporting instant',
    expected: '0.00',
    attempt: {
      eventEffectiveDeadlineAt: minutesFromNow(-8),
      eventEffectiveGraceEndsAt: now,
    },
  },
  {
    name: 'event starting exactly now despite grace',
    expected: '0.00',
    event: { startsAt: now },
    attempt: {},
  },
  {
    name: 'registration deadline already passed',
    expected: '0.00',
    event: { registrationDeadlineAt: now },
  },
  {
    name: 'registration deadline caps grace at thirty minutes',
    expected: '0.00',
    event: { registrationDeadlineAt: minutesFromNow(-30) },
    attempt: { initiatedAt: minutesFromNow(-31) },
  },
  {
    name: 'processing attempt from an earlier generation',
    expected: '0.00',
    attempt: {},
    historical: true,
  },
  {
    name: 'processing payment with a mismatched amount',
    expected: '0.00',
    attempt: {},
    paymentAmount: '12.33',
  },
  {
    name: 'invalidated processing attempt',
    expected: '0.00',
    attempt: {
      eventInvalidatedAt: minutesFromNow(-2),
      eventInvalidationReason: 'REGISTRATION_TERMINATED',
    },
  },
  {
    name: 'cancelled event',
    expected: '0.00',
    event: { status: 'CANCELLED', cancelledAt: now },
  },
  {
    name: 'published event with a cancellation timestamp',
    expected: '0.00',
    event: { cancelledAt: now },
  },
  {
    name: 'closed registration',
    expected: '0.00',
    event: { registrationOpen: false },
  },
  {
    name: 'organizer registration',
    expected: '0.00',
    registration: { participationType: 'ORGANIZER', amountDue: '0' },
  },
  {
    name: 'legacy historical event',
    expected: '0.00',
    event: { legacyHistorical: true },
  },
  {
    name: 'zero amount attendee registration',
    expected: '0.00',
    registration: { amountDue: '0' },
  },
];

const receiptCases = [
  {
    name: 'cash at the inclusive start',
    capture: period.startsAt,
    expected: '1.25',
  },
  {
    name: 'cash at the exclusive end',
    capture: period.endsAt,
    expected: '0.00',
  },
  { name: 'cash before the period', capture: beforePeriod, expected: '0.00' },
  {
    name: 'online provider occurrence beats confirmation and retry timestamps',
    online: true,
    capture: period.endsAt,
    expected: '1.25',
    attempts: [
      { receivedAt: period.endsAt },
      { providerEventAt: period.startsAt, receivedAt: period.endsAt },
      { providerEventAt: period.endsAt },
    ],
  },
  {
    name: 'online confirmation fallback beats receipt and resolution',
    online: true,
    capture: withinPeriod,
    expected: '1.25',
    attempts: [{ receivedAt: period.endsAt, resolvedAt: period.endsAt }],
  },
  {
    name: 'late capture uses legacy receipt before resolution',
    online: true,
    expected: '1.25',
    attempts: [{ receivedAt: withinPeriod, resolvedAt: period.endsAt }],
  },
  {
    name: 'late capture uses legacy resolution when receipt is absent',
    online: true,
    expected: '1.25',
    attempts: [{ resolvedAt: withinPeriod }],
  },
  {
    name: 'late capture uses verified occurrence without confirmation',
    online: true,
    expected: '1.25',
    attempts: [{ providerEventAt: withinPeriod, receivedAt: period.endsAt }],
  },
  {
    name: 'provider occurrence in the future overrides historical confirmation',
    online: true,
    capture: withinPeriod,
    expected: '0.00',
    attempts: [{ providerEventAt: future }],
  },
] satisfies {
  name: string;
  online?: boolean;
  capture?: Date;
  expected: string;
  attempts?: AttemptOverrides[];
}[];

describe('financial aggregation against PostgreSQL', () => {
  let prisma: PrismaService;
  let clubId: string;
  let collaboratorId: string;
  let accountId: string;
  let primaryId: string;
  let cancelledId: string;
  let emptyId: string;
  let draftId: string;
  let foreignId: string;
  const quoteIds = new Map<string, string>();
  const receiptIds = new Map<string, string>();

  function createEvent(
    tx: Prisma.TransactionClient,
    title: string,
    overrides: Partial<Prisma.EventUncheckedCreateInput> = {},
  ) {
    return tx.event.create({
      data: {
        clubId,
        title,
        description: 'Financial fixture',
        category: 'WORKSHOP',
        status: 'PUBLISHED',
        startsAt: minutesFromNow(120),
        registrationDeadlineAt: minutesFromNow(60),
        registrationOpen: true,
        ...overrides,
      },
    });
  }

  function createRegistration(
    tx: Prisma.TransactionClient,
    eventId: string,
    overrides: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {},
  ) {
    return tx.eventRegistration.create({
      data: { eventId, accountId, status: 'CONFIRMED', ...overrides },
    });
  }

  function createPayment(
    tx: Prisma.TransactionClient,
    registration: { id: string; generation: number },
    overrides: Partial<Prisma.PaymentUncheckedCreateInput> = {},
  ) {
    return tx.payment.create({
      data: {
        eventRegistrationId: registration.id,
        eventRegistrationGeneration: registration.generation,
        method: 'IN_PERSON',
        provider: 'MANUAL',
        status: 'CONFIRMED',
        amount: '1.25',
        confirmedAt: withinPeriod,
        confirmedByAccountId: overrides.method === 'ONLINE' ? null : accountId,
        ...overrides,
      },
    });
  }

  function createAttempt(
    tx: Prisma.TransactionClient,
    paymentId: string,
    overrides: AttemptOverrides,
  ) {
    return tx.paymentAttempt.create({
      data: {
        paymentId,
        provider: 'SIMULATED',
        idempotencyKey: randomUUID(),
        status: 'PROCESSING',
        initiatedAt: minutesFromNow(-10),
        nominalDeadlineAt: minutesFromNow(-5),
        processingGraceEndsAt: minutesFromNow(25),
        ...overrides,
      },
    });
  }

  beforeAll(async () => {
    prisma = trackTestDatabaseResource(new PrismaService(), (client) =>
      client.$disconnect(),
    );
    await assertConnectedTestDatabase(prisma);
    await prisma.$transaction(async (tx) => {
      const createClub = (name: string) =>
        tx.club.create({
          data: {
            name,
            description: 'Financial fixture',
            classification: 'GENERAL',
            contactEmail: `${name}@example.com`,
          },
        });
      clubId = (await createClub('financial-primary')).id;
      collaboratorId = (await createClub('financial-collaborator')).id;
      const fixtureClubId = (await createClub('financial-cases')).id;
      accountId = (
        await tx.account.create({
          data: {
            email: 'financial-fixture@example.com',
            role: 'DEANSHIP',
            status: 'ACTIVE',
            passwordHash: 'integration-test-only',
          },
        })
      ).id;

      for (const scenario of quoteCases) {
        const event = await createEvent(tx, scenario.name, {
          clubId: fixtureClubId,
          ...scenario.event,
        });
        quoteIds.set(scenario.name, event.id);
        const registration = await createRegistration(tx, event.id, {
          status: 'PENDING_PAYMENT',
          paymentStatus: 'PENDING',
          amountDue: '12.34',
          paymentDeadlineAt: minutesFromNow(scenario.attempt ? -5 : 5),
          ...scenario.registration,
        });
        if (scenario.attempt) {
          const payment = await createPayment(tx, registration, {
            method: 'ONLINE',
            provider: 'SIMULATED',
            status: 'PROCESSING',
            confirmedAt: null,
            amount: scenario.paymentAmount ?? '12.34',
          });
          await createAttempt(tx, payment.id, {
            status: 'FAILED',
            initiatedAt: minutesFromNow(-11),
          });
          await createAttempt(tx, payment.id, scenario.attempt);
          if (scenario.historical) {
            await tx.eventRegistration.update({
              where: { id: registration.id },
              data: { generation: 2 },
            });
          }
        }
      }

      for (const scenario of receiptCases) {
        const event = await createEvent(tx, scenario.name, {
          clubId: fixtureClubId,
        });
        receiptIds.set(scenario.name, event.id);
        const registration = await createRegistration(tx, event.id);
        const payment = await createPayment(tx, registration, {
          method: scenario.online ? 'ONLINE' : 'IN_PERSON',
          provider: scenario.online ? 'SIMULATED' : 'MANUAL',
          status: scenario.capture ? 'CONFIRMED' : 'REFUND_REQUIRED',
          confirmedAt: scenario.capture ?? null,
        });
        for (const [index, attempt] of (scenario.attempts ?? []).entries()) {
          await createAttempt(tx, payment.id, {
            status: scenario.capture
              ? 'SUCCEEDED'
              : 'LATE_SUCCESS_REFUND_REQUIRED',
            initiatedAt: new Date(beforePeriod.getTime() - 10 + index),
            ...attempt,
          });
        }
      }

      primaryId = (await createEvent(tx, 'Primary', { expensesFiledAt: now }))
        .id;
      cancelledId = (
        await createEvent(tx, 'Cancelled', {
          startsAt: minutesFromNow(-60),
          status: 'CANCELLED',
          cancelledAt: now,
        })
      ).id;
      emptyId = (await createEvent(tx, 'Empty')).id;
      draftId = (await createEvent(tx, 'Draft', { status: 'DRAFT' })).id;
      foreignId = (await createEvent(tx, 'Foreign', { clubId: fixtureClubId }))
        .id;
      await tx.eventClub.create({
        data: {
          eventId: primaryId,
          clubId: collaboratorId,
          status: 'ACCEPTED',
          invitedByAccountId: accountId,
        },
      });
      await tx.eventClub.create({
        data: {
          eventId: foreignId,
          clubId,
          status: 'ACCEPTED',
          invitedByAccountId: accountId,
        },
      });

      const historical = await createRegistration(tx, primaryId);
      const refundCases = [
        { status: 'COMPLETED', amount: '0.10', completedAt: period.startsAt },
        { status: 'COMPLETED', amount: '0.20', completedAt: period.endsAt },
        { status: 'COMPLETED', amount: '0.40', completedAt: future },
        { status: 'COMPLETED', amount: '0.80', completedAt: beforePeriod },
        { status: 'REQUIRED', amount: '1.01', completedAt: null },
        { status: 'PROCESSING', amount: '2.02', completedAt: null },
        { status: 'FAILED', amount: '4.04', completedAt: null },
        { status: 'EXPIRED', amount: '8.08', completedAt: null },
      ] as const;
      for (const refund of refundCases) {
        const payment = await createPayment(tx, historical, {
          amount: refund.amount,
          status:
            refund.status === 'COMPLETED' ? 'REFUNDED' : 'REFUND_REQUIRED',
        });
        await tx.eventRefund.create({
          data: {
            ...refund,
            reason: 'EVENT_CANCELLED',
            method: 'IN_PERSON',
            paymentId: payment.id,
            registrationId: historical.id,
            generation: historical.generation,
            idempotencyKey: randomUUID(),
            requestedAt: minutesFromNow(-60),
          },
        });
      }
      await tx.eventRegistration.update({
        where: { id: historical.id },
        data: {
          generation: 2,
          participationType: 'ORGANIZER',
        },
      });
      const pendingAccount = await tx.account.create({
        data: {
          email: 'financial-pending@example.com',
          role: 'DEANSHIP',
          status: 'ACTIVE',
          passwordHash: 'integration-test-only',
        },
      });
      await createRegistration(tx, primaryId, {
        accountId: pendingAccount.id,
        status: 'PENDING_PAYMENT',
        paymentStatus: 'PENDING',
        amountDue: '3.21',
        paymentDeadlineAt: minutesFromNow(5),
      });
      const cancelled = await createRegistration(tx, cancelledId);
      await createPayment(tx, cancelled, { amount: '2.35' });

      await tx.eventExpense.createMany({
        data: [
          { eventId: primaryId, amount: '0.10', createdAt: period.startsAt },
          { eventId: primaryId, amount: '0.20', createdAt: withinPeriod },
          { eventId: primaryId, amount: '1.00', createdAt: period.endsAt },
          { eventId: primaryId, amount: '2.00', createdAt: beforePeriod },
          { eventId: primaryId, amount: '4.00', createdAt: future },
          {
            eventId: primaryId,
            amount: '8.00',
            createdAt: withinPeriod,
            removedAt: now,
          },
          { eventId: cancelledId, amount: '0.41', createdAt: withinPeriod },
          { eventId: draftId, amount: '16.00', createdAt: withinPeriod },
          { eventId: foreignId, amount: '32.00', createdAt: withinPeriod },
        ].map((expense) => ({
          ...expense,
          label: 'Fixture expense',
          createdById: accountId,
        })),
      });
    });
  });

  it.each(quoteCases)(
    'applies PostgreSQL-backed quote rules for $name',
    async ({ name, expected }) => {
      const eventId = quoteIds.get(name)!;
      const validId = quoteIds.get(
        'valid processing grace and a failed retry',
      )!;
      const noAttemptId = quoteIds.get('exact payment deadline')!;
      const totals = await aggregateMultipleEventFinancialTotals(
        prisma,
        [eventId, validId, noAttemptId],
        now,
        period,
      );
      expect(totals.get(eventId)?.pendingAmount.toFixed(2)).toBe(expected);
      expect(totals.get(validId)?.pendingAmount.toFixed(2)).toBe('12.34');
      expect(totals.get(noAttemptId)?.pendingAmount.toFixed(2)).toBe('0.00');
    },
  );

 it.each(receiptCases)(
  'recognizes receipts for $name',
  async ({ name, expected, online }) => {
    const eventId = receiptIds.get(name)!;

    const totals = await aggregateEventFinancialTotals(
      prisma,
      eventId,
      now,
      period,
    );

    expect(totals.grossRevenue.toFixed(2)).toBe(expected);

    expect(totals.cashRevenue.toFixed(2)).toBe(
      online ? '0.00' : expected,
    );

    expect(totals.onlineRevenue.toFixed(2)).toBe(
      online ? expected : '0.00',
    );

    expect(
      totals.cashRevenue
        .plus(totals.onlineRevenue)
        .toFixed(2),
    ).toBe(expected);
  },
);

  it('excludes future provider occurrences even without a reporting period', async () => {
    const id = receiptIds.get(
      'provider occurrence in the future overrides historical confirmation',
    )!;
    const totals = await aggregateEventFinancialTotals(prisma, id, now);
    expect(totals.grossRevenue.toFixed(2)).toBe('0.00');
  });

  it.each([
    { name: 'all time', window: undefined, refunds: '1.10', expenses: '3.30' },
    {
      name: 'historical year',
      window: period,
      refunds: '0.10',
      expenses: '0.30',
    },
  ])(
    'matches 72a50eb in one repeatable-read snapshot for $name',
    async ({ window, refunds, expenses }) => {
      await prisma.$transaction(
        async (tx) => {
          const eventIds = [
            primaryId,
            cancelledId,
            emptyId,
            draftId,
            foreignId,
            ...quoteIds.values(),
            ...receiptIds.values(),
          ];
          const batch = await aggregateMultipleEventFinancialTotals(
            tx,
            eventIds,
            now,
            window,
          );
          expect([...batch.keys()]).toEqual(eventIds);
          for (const id of eventIds) {
            const original = await referenceEventFinancialTotals(
              tx,
              id,
              now,
              window,
            );
            expect(batch.get(id)).toEqual(original);

            const actual = batch.get(id)!;

expect(
  actual.cashRevenue
    .plus(actual.onlineRevenue)
    .toFixed(2),
).toBe(
  actual.grossRevenue.toFixed(2),
);
            expect(
              await aggregateEventFinancialTotals(tx, id, now, window),
            ).toEqual(original);
          }
          const primary = batch.get(primaryId)!;
          expect(primary.cashRevenue.toFixed(2)).toBe('16.65');
          expect(primary.onlineRevenue.toFixed(2)).toBe('0.00');
          expect(primary.grossRevenue.toFixed(2)).toBe('16.65');
          expect(primary.completedRefunds.toFixed(2)).toBe(refunds);
          expect(primary.refundDue.toFixed(2)).toBe('7.07');
          expect(primary.expiredRefundAmount.toFixed(2)).toBe('8.08');
          expect(primary.expenses.toFixed(2)).toBe(expenses);
          expect(batch.get(cancelledId)?.expenses.toFixed(2)).toBe('0.41');
          expect(batch.get(emptyId)?.expenses.toFixed(2)).toBe('0.00');

          const club = await aggregateClubEventFinances(
            tx,
            clubId,
            now,
            window,
          );
          expect(club).toEqual(
            await referenceClubEventFinances(tx, clubId, now, window),
          );
          expect(club.eventCount).toBe(3);
          expect(club.totals.cashRevenue.toFixed(2)).toBe('19.00');

expect(club.totals.onlineRevenue.toFixed(2)).toBe('0.00');

expect(
  club.totals.cashRevenue
    .plus(club.totals.onlineRevenue)
    .toFixed(2),
).toBe(
  club.totals.grossRevenue.toFixed(2),
);
          expect(club.items.map((item) => item.eventId)).toEqual(
            [primaryId, emptyId].sort().concat(cancelledId),
          );
          const collaborator = await aggregateClubEventFinances(
            tx,
            collaboratorId,
            now,
            window,
          );
          expect(collaborator).toEqual(
            await referenceClubEventFinances(tx, collaboratorId, now, window),
          );
          expect(collaborator).toMatchObject({ eventCount: 0, items: [] });

          if (window) {
            expect(
              Object.fromEntries(
                Object.entries(club.totals).map(([key, value]) => [
                  key,
                  value.toFixed(2),
                ]),
              ),
           ).toEqual({
              grossRevenue: '19.00',
              cashRevenue: '19.00',
              onlineRevenue: '0.00',
              completedRefunds: '0.10',
              refundDue: '7.07',
              expiredRefundAmount: '8.08',
              pendingAmount: '3.21',
              expenses: '0.71',
              netRevenue: '18.90',
              netContribution: '18.19',
              netRevenueAfterLiabilities: '11.83',
              netContributionAfterLiabilities: '11.12',
            });
            expect(
              club.items.find((item) => item.eventId === primaryId),
            ).toEqual({
              eventId: primaryId,
              title: 'Primary',
              status: 'PUBLISHED',
              startsAt: minutesFromNow(120),
              endsAt: null,
              expensesFiledAt: now,
              financialOwnership: 'PRIMARY',
             currency: 'ILS',
              grossRevenue: '16.65',
              cashRevenue: '16.65',
              onlineRevenue: '0.00',
              completedRefunds: '0.10',
              refundDue: '7.07',
              expiredRefundAmount: '8.08',
              pendingAmount: '3.21',
              pendingAmountBasis: 'OUTSTANDING_REGISTRATION_QUOTES',
              pendingAmountIsImmediatelyCollectible: false,
              expenses: '0.30',
              netRevenue: '16.55',
              netContribution: '16.25',
              netRevenueAfterLiabilities: '9.48',
              netContributionAfterLiabilities: '9.18',
            });
          }
        },
        { isolationLevel: 'RepeatableRead' },
      );
    },
  );
});
