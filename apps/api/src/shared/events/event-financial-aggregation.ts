import {
  Prisma,
} from '../../generated/prisma/client';

import {
  createEmptyEventFinancialTotals,
  finalizeEventFinancialTotals,
} from './event-financial-totals';

import type {
  EventFinancialTotals,
} from './event-financial-totals';

export interface EventFinancialPeriod {
  startsAt: Date;
  endsAt: Date;
}

function isWithinPeriod(
  instant: Date,
  period?: EventFinancialPeriod,
): boolean {
  return (
    !period ||
    (
      instant >= period.startsAt &&
      instant < period.endsAt
    )
  );
}

/**
 * Aggregate financial totals for multiple events.
 *
 * Financial records are retrieved collectively,
 * rather than executing separate database queries
 * for each event.
 *
 * Historical payment generations and existing
 * financial recognition rules are preserved.
 */
export async function aggregateMultipleEventFinancialTotals(
  tx: Prisma.TransactionClient,
  eventIds: readonly string[],
  now: Date,
  period?: EventFinancialPeriod,
): Promise<Map<string, EventFinancialTotals>> {

  const uniqueEventIds = [
    ...new Set(eventIds),
  ];

  const totalsByEvent =
    new Map<string, EventFinancialTotals>();

  for (const eventId of uniqueEventIds) {
    totalsByEvent.set(
      eventId,
      createEmptyEventFinancialTotals(),
    );
  }

  /*
   * Empty input requires no database operations.
   */
  if (uniqueEventIds.length === 0) {
    return totalsByEvent;
  }

  /*
   * 1. Recognized financial receipts.
   *
   * Every qualifying payment represents one receipt,
   * including payments from historical registration
   * generations.
   */
  const payments =
    await tx.payment.findMany({
      where: {
        membershipApplicationId: null,

        currency: 'ILS',

        eventRegistration: {
          eventId: {
            in: uniqueEventIds,
          },
        },

        status: {
          in: [
            'CONFIRMED',
            'REFUND_REQUIRED',
            'REFUNDED',
          ],
        },
      },

      select: {
        id: true,

        method: true,

        amount: true,

        confirmedAt: true,

        eventRegistration: {
          select: {
            eventId: true,
          },
        },

        attempts: {
          where: {
            status: {
              in: [
                'SUCCEEDED',
                'LATE_SUCCESS_REFUND_REQUIRED',
                'REFUNDED',
              ],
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

  for (const payment of payments) {
    const eventId =
      payment.eventRegistration?.eventId;

    if (!eventId) {
      continue;
    }

    const totals =
      totalsByEvent.get(eventId);

    if (!totals) {
      continue;
    }

    let capturedAt: Date | null = null;

    if (payment.method === 'ONLINE') {
      /*
       * Prefer verified provider capture occurrence.
       */
      for (const attempt of payment.attempts) {
        if (attempt.providerEventAt) {
          capturedAt =
            attempt.providerEventAt;

          break;
        }
      }

      /*
       * Historical confirmed payment fallback.
       */
      if (!capturedAt) {
        capturedAt =
          payment.confirmedAt;
      }

      /*
       * Legacy late-capture fallback.
       */
      if (!capturedAt) {
        for (const attempt of payment.attempts) {
          capturedAt =
            attempt.receivedAt ??
            attempt.resolvedAt;

          if (capturedAt) {
            break;
          }
        }
      }
    } else {
      /*
       * Cash recognition uses confirmation time.
       */
      capturedAt =
        payment.confirmedAt;
    }

    if (
      !capturedAt ||
      capturedAt > now ||
      !isWithinPeriod(capturedAt, period)
    ) {
      continue;
    }

    totals.grossRevenue =
      totals.grossRevenue.plus(
        payment.amount,
      );

    if (payment.method === 'IN_PERSON') {
      totals.cashRevenue =
        totals.cashRevenue.plus(
          payment.amount,
        );
    }

    if (payment.method === 'ONLINE') {
      totals.onlineRevenue =
        totals.onlineRevenue.plus(
          payment.amount,
        );
    }
  }

  /*
   * 2. Completed refunds and current liabilities.
   */
  const refunds =
    await tx.eventRefund.findMany({
      where: {
        currency: 'ILS',

        registration: {
          eventId: {
            in: uniqueEventIds,
          },
        },
      },

      select: {
        amount: true,

        status: true,

        completedAt: true,

        registration: {
          select: {
            eventId: true,
          },
        },
      },
    });

  for (const refund of refunds) {
    const totals =
      totalsByEvent.get(
        refund.registration.eventId,
      );

    if (!totals) {
      continue;
    }

    if (
      refund.status === 'COMPLETED' &&
      refund.completedAt &&
      refund.completedAt <= now &&
      isWithinPeriod(
        refund.completedAt,
        period,
      )
    ) {
      totals.completedRefunds =
        totals.completedRefunds.plus(
          refund.amount,
        );
    }

    if (
      refund.status === 'REQUIRED' ||
      refund.status === 'PROCESSING' ||
      refund.status === 'FAILED'
    ) {
      totals.refundDue =
        totals.refundDue.plus(
          refund.amount,
        );
    }

    if (refund.status === 'EXPIRED') {
      totals.expiredRefundAmount =
        totals.expiredRefundAmount.plus(
          refund.amount,
        );
    }
  }

  /*
   * 3. Current payable attendee registrations.
   *
   * Outstanding registration quotes are independent
   * of the selected historical reporting period.
   */
  const pendingRegistrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId: {
          in: uniqueEventIds,
        },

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

        eventId: true,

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

  /*
   * 4. Unresolved payment processing attempts.
   *
   * Preserve generation-specific processing
   * entitlement and effective deadline rules.
   */
  const processingAttempts =
    await tx.paymentAttempt.findMany({
      where: {
        eventInvalidatedAt: null,

        status: {
          in: [
            'INITIATED',
            'PROCESSING',
            'UNKNOWN',
          ],
        },

        payment: {
          status: 'PROCESSING',

          currency: 'ILS',

          eventRegistration: {
            eventId: {
              in: uniqueEventIds,
            },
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

  const attemptsByRegistration =
    new Map<
      string,
      typeof processingAttempts
    >();

  for (const attempt of processingAttempts) {
    const registrationId =
      attempt.payment.eventRegistrationId;

    const generation =
      attempt.payment.eventRegistrationGeneration;

    if (
      !registrationId ||
      generation === null
    ) {
      continue;
    }

    const key =
      `${registrationId}:${generation}`;

    const existing =
      attemptsByRegistration.get(key);

    if (existing) {
      existing.push(attempt);
    } else {
      attemptsByRegistration.set(
        key,
        [attempt],
      );
    }
  }

  for (const registration of pendingRegistrations) {
    const totals =
      totalsByEvent.get(
        registration.eventId,
      );

    if (
      !totals ||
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

    const hasProcessingEntitlement =
      registrationAttempts.some(attempt => {
        if (
          attempt.payment.eventRegistrationId !==
            registration.id ||

          attempt.payment.eventRegistrationGeneration !==
            registration.generation ||

          !attempt.payment.amount.equals(
            registration.amountDue,
          )
        ) {
          return false;
        }

        const effectiveDeadline = Math.min(
          nominalCutoff,

          attempt.nominalDeadlineAt.getTime(),

          (
            attempt.eventEffectiveDeadlineAt ??
            attempt.nominalDeadlineAt
          ).getTime(),
        );

        const effectiveGrace = Math.min(
          attempt.processingGraceEndsAt.getTime(),

          (
            attempt.eventEffectiveGraceEndsAt ??
            attempt.processingGraceEndsAt
          ).getTime(),

          effectiveDeadline +
            30 * 60 * 1000,

          registration.event.startsAt!.getTime(),
        );

        return (
          attempt.initiatedAt.getTime() <
            effectiveDeadline &&

          now.getTime() <
            effectiveGrace
        );
      });

    if (
      now.getTime() < nominalCutoff ||
      hasProcessingEntitlement
    ) {
      totals.pendingAmount =
        totals.pendingAmount.plus(
          registration.amountDue,
        );
    }
  }

  /*
   * 5. Group active expenses by event directly
   * in PostgreSQL.
   */
  const expenses =
    await tx.eventExpense.groupBy({
      by: ['eventId'],

      where: {
        eventId: {
          in: uniqueEventIds,
        },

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

  for (const expense of expenses) {
    const totals =
      totalsByEvent.get(
        expense.eventId,
      );

    if (!totals) {
      continue;
    }

    totals.expenses =
      expense._sum.amount ??
      new Prisma.Decimal(0);
  }

  /*
   * Finalize independent event totals.
   */
  for (
    const [eventId, totals]
    of totalsByEvent
  ) {
    totalsByEvent.set(
      eventId,
      finalizeEventFinancialTotals(totals),
    );
  }

  return totalsByEvent;
}

/**
 * Preserve the original single-event interface.
 *
 * Both single-event and club-wide financial
 * reporting now share the same implementation.
 */
export async function aggregateEventFinancialTotals(
  tx: Prisma.TransactionClient,
  eventId: string,
  now: Date,
  period?: EventFinancialPeriod,
): Promise<EventFinancialTotals> {

  const totalsByEvent =
    await aggregateMultipleEventFinancialTotals(
      tx,
      [eventId],
      now,
      period,
    );

  return (
    totalsByEvent.get(eventId) ??
    createEmptyEventFinancialTotals()
  );
}