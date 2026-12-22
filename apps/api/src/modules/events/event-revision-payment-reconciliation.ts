import {
  Prisma,
} from '../../generated/prisma/client';

import {
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  notifyPendingCapacityReached,
} from '../../shared/events/event-capacity-notifications';
import {
  eventPaymentConflict,
} from '../../shared/events/event-payment-rules';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';

/**
 * Executes under the event and participating club locks
 * during atomic material revision publication.
 */
export async function reconcileRevisionPaymentTerms(
  tx: Prisma.TransactionClient,

  eventId: string,

  now: Date,
): Promise<void> {
  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },
    });

  if (
    event.status !== 'PUBLISHED' ||
    event.cancelledAt ||
    event.legacyHistorical ||
    !event.startsAt
  ) {
    return eventPaymentConflict(
      'EVENT_REVISION_NOT_ALLOWED',
      'Payment reconciliation requires a valid published event.',
    );
  }

  if (!event.registrationOpen) {
    return;
  }

  if (!event.registrationDeadlineAt) {
    return eventPaymentConflict(
      'EVENT_REVISION_NOT_ALLOWED',
      'The revised registration deadline is missing.',
    );
  }

  const revisedCutoff = new Date(
    Math.min(
      event.startsAt.getTime(),

      event.registrationDeadlineAt.getTime(),
    ),
  );


  const affectedCashPayments =
  await tx.payment.findMany({
    where: {
      method: 'IN_PERSON',

      status: 'AWAITING_CASH',

      eventRegistration: {
        eventId,

        participationType: 'ATTENDEE',

        status: 'PENDING_PAYMENT',

        paymentDeadlineAt: {
          gt: revisedCutoff,
        },
      },
    },

    select: {
      eventRegistrationGeneration: true,

      eventRegistration: {
        select: {
          id: true,
          generation: true,
        },
      },
    },
  });

  /*
   * Existing registration deadlines may only
   * become earlier.
   */
  await tx.eventRegistration.updateMany({
    where: {
      eventId,

      participationType: 'ATTENDEE',

      status: {
        in: [
          'PENDING_PAYMENT',
          'CONFIRMED',
        ],
      },

      paymentDeadlineAt: {
        gt: revisedCutoff,
      },
    },

    data: {
      paymentDeadlineAt: revisedCutoff,
    },
  });

  if (revisedCutoff.getTime() > now.getTime()) {
  for (const payment of affectedCashPayments) {
    const registration = payment.eventRegistration;

    if (
      !registration ||
      registration.generation !==
        payment.eventRegistrationGeneration
    ) {
      continue;
    }

    await notifyEventFinancialTransition(tx, {
      kind: 'CASH_PAYMENT_DEADLINE_CHANGED',

      registrationId: registration.id,

      transitionId: [
        registration.id,
        registration.generation,
        event.revision,
        revisedCutoff.toISOString(),
      ].join(':'),

      occurredAt: now,
    });
  }
}

  const attempts =
    await tx.paymentAttempt.findMany({
      where: {
        payment: {
          eventRegistration: {
            eventId,
          },

          status: 'PROCESSING',
        },

        eventInvalidatedAt: null,

        status: {
          in: [
            'INITIATED',
            'PROCESSING',
            'UNKNOWN',
          ],
        },
      },

      select: {
        id: true,

        initiatedAt: true,

        nominalDeadlineAt: true,

        processingGraceEndsAt: true,

        eventEffectiveDeadlineAt: true,

        eventEffectiveGraceEndsAt: true,

        payment: {
          select: {
            eventRegistrationGeneration: true,

            eventRegistration: {
              select: {
                generation: true,

                participationType: true,

                status: true,

                paymentDeadlineAt: true,
              },
            },
          },
        },
      },
    });

  for (const attempt of attempts) {
    const registration =
      attempt.payment.eventRegistration;

    if (
      !registration ||

      registration.generation !==
        attempt.payment.eventRegistrationGeneration ||

      registration.participationType !== 'ATTENDEE' ||

      registration.status !== 'PENDING_PAYMENT' ||

      !registration.paymentDeadlineAt
    ) {
      continue;
    }

    /*
     * Include previously shortened effective
     * deadlines so later revisions cannot restore
     * time that was already removed.
     */
    const effectiveDeadline = new Date(
      Math.min(
        attempt.nominalDeadlineAt.getTime(),

        attempt.eventEffectiveDeadlineAt
          ?.getTime() ??
          attempt.nominalDeadlineAt.getTime(),

        registration.paymentDeadlineAt.getTime(),

        revisedCutoff.getTime(),
      ),
    );

    const effectiveGrace = new Date(
      Math.min(
        attempt.processingGraceEndsAt.getTime(),

        attempt.eventEffectiveGraceEndsAt
          ?.getTime() ??
          attempt.processingGraceEndsAt.getTime(),

        effectiveDeadline.getTime() +
          30 * 60 * 1000,

        event.startsAt.getTime(),
      ),
    );

    /*
     * The original nominal deadline, initiation
     * timestamp and grace remain immutable.
     */
    await tx.paymentAttempt.update({
      where: {
        id: attempt.id,
      },

      data: {
        eventEffectiveDeadlineAt:
          effectiveDeadline,

        eventEffectiveGraceEndsAt:
          effectiveGrace,
      },
    });
  }

  /*
   * Expire cash selections that are no longer
   * collectible under the revised cutoff.
   */
  await tx.payment.updateMany({
    where: {
      method: 'IN_PERSON',

      status: 'AWAITING_CASH',

      eventRegistration: {
        eventId,

        participationType: 'ATTENDEE',

        status: 'PENDING_PAYMENT',

        paymentDeadlineAt: {
          lte: now,
        },
      },
    },

    data: {
      status: 'EXPIRED',
    },
  });

  const capacity =
    await getEventCapacity(
      tx,

      eventId,

      event.capacity,
    );

  if (
    event.capacity !== null &&

    capacity.confirmedAttendeeCount >
      event.capacity
  ) {
    return eventPaymentConflict(
      'CAPACITY_BELOW_CONFIRMED',

      'The revised capacity is below confirmed attendee participation.',
    );
  }

  if (capacity.isFull) {
    const invalidationWhere: Prisma.PaymentAttemptWhereInput = {
      payment: {
        eventRegistration: {
          eventId,
        },
      },

      eventInvalidatedAt: null,

      status: {
        in: [
          'INITIATED',
          'PROCESSING',
          'UNKNOWN',
        ],
      },
    };


    await tx.paymentAttempt.updateMany({
      where: invalidationWhere,

      data: {
        eventInvalidatedAt: now,

        eventInvalidationReason:
          'CAPACITY_FILLED',
      },
    });

    // Only a capacity change from the published base can fill the event.
    const revision = await tx.eventRevision.findUnique({
      where: { eventId_proposedRevision: { eventId, proposedRevision: event.revision } },
      select: { baseRevision: true },
    });
    const baseApproval = revision && await tx.eventApproval.findFirst({
      where: { eventId, revision: revision.baseRevision, status: 'APPROVED' },
      orderBy: { round: 'desc' },
      select: { proposalSnapshot: true },
    });
    const snapshot = baseApproval?.proposalSnapshot;
    const previousCapacity = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
      ? snapshot.capacity
      : undefined;
    if (previousCapacity === null ||
      (typeof previousCapacity === 'number' && previousCapacity > capacity.confirmedAttendeeCount)) {
      await notifyPendingCapacityReached(tx, eventId, `revision:${event.revision}`, now);
    }
  }
}