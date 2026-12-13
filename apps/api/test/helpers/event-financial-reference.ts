// Test-only reference based on 72a50eb.
// Retains the original per-event queries.
// Extended in Sprint 9J.12 to verify cash and online revenue breakdowns.
import { Prisma } from '../../src/generated/prisma/client';
import {
  createEmptyEventFinancialTotals,
  finalizeEventFinancialTotals,
  serializeEventFinancialTotals,
} from '../../src/shared/events/event-financial-totals';
import type { EventFinancialTotals } from '../../src/shared/events/event-financial-totals';
export interface EventFinancialPeriod {
  startsAt: Date;
  endsAt: Date;
}
function isWithinPeriod(instant: Date, period?: EventFinancialPeriod): boolean {
  return !period || (instant >= period.startsAt && instant < period.endsAt);
}
/**
 * Calculate financial totals using existing
 * payment, refund and expense records.
 *
 * Each Payment represents one financial receipt.
 *
 * Do not restrict historical payments to the
 * registration's current generation or role.
 */
export async function referenceEventFinancialTotals(
  tx: Prisma.TransactionClient,
  eventId: string,
  now: Date,
  period?: EventFinancialPeriod,
): Promise<EventFinancialTotals> {
  const totals = createEmptyEventFinancialTotals();
  const payments = await tx.payment.findMany({
    where: {
      membershipApplicationId: null,
      currency: 'ILS',
      eventRegistration: {
        eventId,
      },
      status: {
        in: ['CONFIRMED', 'REFUND_REQUIRED', 'REFUNDED'],
      },
    },
    select: {
      id: true,
      method: true,
      amount: true,
      confirmedAt: true,
      attempts: {
        where: {
          status: {
            in: ['SUCCEEDED', 'LATE_SUCCESS_REFUND_REQUIRED', 'REFUNDED'],
          },
        },
        select: {
          providerEventAt: true,
          resolvedAt: true,
          receivedAt: true,
        },
        orderBy: [
          {
            initiatedAt: 'asc',
          },
          {
            id: 'asc',
          },
        ],
      },
    },
  });
  /*
   * Cash receipts have confirmedAt.
   *
   * Late online captures may have no confirmedAt,
   * but retain verified capture evidence.
   */
  for (const payment of payments) {
    let capturedAt: Date | null = null;
    if (payment.method === 'ONLINE') {
      /*
       * Financial recognition follows the verified
       * provider capture occurrence, not the time
       * at which ClubHub processed the callback.
       */
      for (const attempt of payment.attempts) {
        if (attempt.providerEventAt) {
          capturedAt = attempt.providerEventAt;
          break;
        }
      }
      /*
       * Historical confirmed payments may lack
       * provider occurrence evidence.
       */
      if (!capturedAt) {
        capturedAt = payment.confirmedAt;
      }
      /*
       * Legacy late-capture fallback where original
       * provider occurrence evidence is unavailable.
       */
      if (!capturedAt) {
        for (const attempt of payment.attempts) {
          capturedAt = attempt.receivedAt ?? attempt.resolvedAt;
          if (capturedAt) {
            break;
          }
        }
      }
    } else {
      /*
       * Cash recognition uses the authenticated
       * cash confirmation timestamp.
       */
      capturedAt = payment.confirmedAt;
    }
    if (
      !capturedAt ||
      capturedAt > now ||
      !isWithinPeriod(capturedAt, period)
    ) {
      continue;
    }
totals.grossRevenue = totals.grossRevenue.plus(payment.amount);

if (payment.method === 'IN_PERSON') {
  totals.cashRevenue = totals.cashRevenue.plus(
    payment.amount,
  );
}

if (payment.method === 'ONLINE') {
  totals.onlineRevenue = totals.onlineRevenue.plus(
    payment.amount,
  );
}
  }
  /*
   * Completed refunds reduce recognized receipts.
   *
   * Outstanding obligations are reported separately.
   */
  const refunds = await tx.eventRefund.findMany({
    where: {
      currency: 'ILS',
      registration: {
        eventId,
      },
    },
    select: {
      amount: true,
      status: true,
      completedAt: true,
    },
  });
  for (const refund of refunds) {
    if (
      refund.status === 'COMPLETED' &&
      refund.completedAt &&
      refund.completedAt <= now &&
      isWithinPeriod(refund.completedAt, period)
    ) {
      totals.completedRefunds = totals.completedRefunds.plus(refund.amount);
    }
    if (
      refund.status === 'REQUIRED' ||
      refund.status === 'PROCESSING' ||
      refund.status === 'FAILED'
    ) {
      totals.refundDue = totals.refundDue.plus(refund.amount);
    }
    if (refund.status === 'EXPIRED') {
      totals.expiredRefundAmount = totals.expiredRefundAmount.plus(
        refund.amount,
      );
    }
  }
  /*
   * Pending payments are based on current
   * payable attendee registrations.
   *
   * Sum each registration once, regardless
   * of its payment method or retry history.
   */
  const pendingRegistrations = await tx.eventRegistration.findMany({
    where: {
      eventId,
      participationType: 'ATTENDEE',
      status: 'PENDING_PAYMENT',
      amountDue: {
        gt: 0,
      },
      currency: 'ILS',
      event: {
        status: 'PUBLISHED',
        cancelledAt: null,
        legacyHistorical: false,
        registrationOpen: true,
        startsAt: {
          gt: now,
        },
      },
    },
    select: {
      id: true,
      generation: true,
      amountDue: true,
      paymentDeadlineAt: true,
      event: {
        select: {
          startsAt: true,
          registrationDeadlineAt: true,
        },
      },
    },
  });
  const processingAttempts = await tx.paymentAttempt.findMany({
    where: {
      eventInvalidatedAt: null,
      status: {
        in: ['INITIATED', 'PROCESSING', 'UNKNOWN'],
      },
      payment: {
        status: 'PROCESSING',
        currency: 'ILS',
        eventRegistration: {
          eventId,
        },
      },
    },
    select: {
      initiatedAt: true,
      nominalDeadlineAt: true,
      processingGraceEndsAt: true,
      eventEffectiveDeadlineAt: true,
      eventEffectiveGraceEndsAt: true,
      payment: {
        select: {
          eventRegistrationId: true,
          eventRegistrationGeneration: true,
          amount: true,
        },
      },
    },
  });
  /*
   * Index attempts by registration generation
   * instead of scanning every attempt for every
   * pending registration.
   */
  const attemptsByRegistration = new Map<string, typeof processingAttempts>();
  for (const attempt of processingAttempts) {
    const registrationId = attempt.payment.eventRegistrationId;
    const generation = attempt.payment.eventRegistrationGeneration;
    if (!registrationId || generation === null) {
      continue;
    }
    const key = `${registrationId}:${generation}`;
    const existing = attemptsByRegistration.get(key);
    if (existing) {
      existing.push(attempt);
    } else {
      attemptsByRegistration.set(key, [attempt]);
    }
  }
  for (const registration of pendingRegistrations) {
    if (
      !registration.paymentDeadlineAt ||
      !registration.event.startsAt ||
      !registration.event.registrationDeadlineAt
    ) {
      continue;
    }
    const nominalCutoff = Math.min(
      registration.paymentDeadlineAt.getTime(),
      registration.event.registrationDeadlineAt.getTime(),
      registration.event.startsAt.getTime(),
    );
    const registrationAttempts =
      attemptsByRegistration.get(
        `${registration.id}:${registration.generation}`,
      ) ?? [];
    const hasProcessingEntitlement = registrationAttempts.some((attempt) => {
      if (
        attempt.payment.eventRegistrationId !== registration.id ||
        attempt.payment.eventRegistrationGeneration !==
          registration.generation ||
        !attempt.payment.amount.equals(registration.amountDue)
      ) {
        return false;
      }
      const effectiveDeadline = Math.min(
        nominalCutoff,
        attempt.nominalDeadlineAt.getTime(),
        (
          attempt.eventEffectiveDeadlineAt ?? attempt.nominalDeadlineAt
        ).getTime(),
      );
      const effectiveGrace = Math.min(
        attempt.processingGraceEndsAt.getTime(),
        (
          attempt.eventEffectiveGraceEndsAt ?? attempt.processingGraceEndsAt
        ).getTime(),
        effectiveDeadline + 30 * 60 * 1000,
        registration.event.startsAt!.getTime(),
      );
      return (
        attempt.initiatedAt.getTime() < effectiveDeadline &&
        now.getTime() < effectiveGrace
      );
    });
    if (now.getTime() < nominalCutoff || hasProcessingEntitlement) {
      totals.pendingAmount = totals.pendingAmount.plus(registration.amountDue);
    }
  }
  /*
   * Only non-removed expense records
   * contribute to financial totals.
   */
  const expenses = await tx.eventExpense.aggregate({
    where: {
      eventId,
      currency: 'ILS',
      removedAt: null,
      createdAt: period
        ? {
            gte: period.startsAt,
            lt: period.endsAt,
            lte: now,
          }
        : {
            lte: now,
          },
    },
    _sum: {
      amount: true,
    },
  });
totals.expenses = expenses._sum.amount ?? totals.expenses;
  return finalizeEventFinancialTotals(totals);
}
export async function referenceClubEventFinances(
  tx: Prisma.TransactionClient,
  clubId: string,
  now: Date,
  period?: EventFinancialPeriod,
) {
  /*
   * Financial ownership belongs exclusively
   * to Event.clubId, the primary organizer.
   */
  const events = await tx.event.findMany({
    where: {
      clubId,
      status: {
        in: ['PUBLISHED', 'CANCELLED'],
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
  const combined = createEmptyEventFinancialTotals();
  const items = [];
  for (const event of events) {
    const totals = await referenceEventFinancialTotals(
      tx,
      event.id,
      now,
      period,
    );
combined.grossRevenue = combined.grossRevenue.plus(
  totals.grossRevenue,
);

combined.cashRevenue = combined.cashRevenue.plus(
  totals.cashRevenue,
);

combined.onlineRevenue = combined.onlineRevenue.plus(
  totals.onlineRevenue,
);
    combined.completedRefunds = combined.completedRefunds.plus(
      totals.completedRefunds,
    );
    combined.refundDue = combined.refundDue.plus(totals.refundDue);
    combined.expiredRefundAmount = combined.expiredRefundAmount.plus(
      totals.expiredRefundAmount,
    );
    combined.pendingAmount = combined.pendingAmount.plus(totals.pendingAmount);
    combined.expenses = combined.expenses.plus(totals.expenses);
    items.push({
      eventId: event.id,
      title: event.title,
      status: event.status,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      expensesFiledAt: event.expensesFiledAt,
      financialOwnership: 'PRIMARY' as const,
      ...serializeEventFinancialTotals(totals),
    });
  }
  return {
    totals: finalizeEventFinancialTotals(combined),
    eventCount: events.length,
    items,
  };
}
