import {
  Injectable,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  EventRegistrationLifecycleService,
} from '../events/event-registration-lifecycle.service';


import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';

@Injectable()
export class EventPaymentExpirationService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly lifecycle:
      EventRegistrationLifecycleService,

  ) {}

 async expireRegistration(
  registrationId: string,
): Promise<boolean> {
  return withEventTransactionRetry(
    () => this.prisma.$transaction(
      async tx => {
        const initial =
          await tx.eventRegistration.findUnique({
            where: {
              id: registrationId,
            },

            select: {
              eventId: true,
            },
          });

        if (!initial) {
          return false;
        }

        await lockEventWithClubs(
          tx,
          initial.eventId,
        );


        return this.expireUnderEventLock(
          tx,
          registrationId,
        );
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .ReadCommitted,
      },
    ),
  );
}

/**
 * The caller must already hold the participating
 * club locks and event lock.
 *
 * This method must not open another transaction.
 */
async expireUnderEventLock(
  tx: Prisma.TransactionClient,

  registrationId: string,

  options: {
    suppressNotification?: boolean;
  } = {},
): Promise<boolean> {
  const registration =
    await tx.eventRegistration.findUnique({
      where: {
        id: registrationId,
      },
    });

  if (
    !registration ||

    registration.participationType !==
      'ATTENDEE' ||

    registration.status !==
      'PENDING_PAYMENT' ||

    !registration.paymentDeadlineAt
  ) {
    return false;
  }

  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: registration.eventId,
      },
    });

  if (
    event.status !== 'PUBLISHED' ||

    event.cancelledAt ||

    event.legacyHistorical ||

    !event.startsAt ||

    !event.registrationDeadlineAt
  ) {
    return false;
  }

  const now =
    await getEventTransactionTime(tx);

  const nominalCutoff = new Date(
    Math.min(
      registration.paymentDeadlineAt.getTime(),

      event.registrationDeadlineAt.getTime(),

      event.startsAt.getTime(),
    ),
  );

  if (now < nominalCutoff) {
    return false;
  }

  const target = {
    eventRegistrationId:
      registration.id,

    eventRegistrationGeneration:
      registration.generation,
  };

  const unresolvedAttempts =
  await tx.paymentAttempt.findMany({
    where: {
      payment: {
        ...target,

        status: 'PROCESSING',
      },

      status: {
        in: [
          'INITIATED',
          'PROCESSING',
          'UNKNOWN',
        ],
      },

      eventInvalidatedAt: null,
    },

    select: {
      initiatedAt: true,

      nominalDeadlineAt: true,

      processingGraceEndsAt: true,

      eventEffectiveDeadlineAt: true,

      eventEffectiveGraceEndsAt: true,
    },
  });

const qualifyingAttempt =
  unresolvedAttempts.some(attempt => {
    const effectiveDeadline =
      Math.min(
        nominalCutoff.getTime(),

        attempt.nominalDeadlineAt.getTime(),

        attempt.eventEffectiveDeadlineAt
          ?.getTime() ??
          attempt.nominalDeadlineAt.getTime(),
      );

    const effectiveGrace =
      Math.min(
        attempt.processingGraceEndsAt.getTime(),

        attempt.eventEffectiveGraceEndsAt
          ?.getTime() ??
          attempt.processingGraceEndsAt.getTime(),

        effectiveDeadline +
          30 * 60 * 1000,

        event.startsAt!.getTime(),
      );

    return (
      attempt.initiatedAt.getTime() <
        effectiveDeadline &&

      now.getTime() <
        effectiveGrace
    );
  });

  if (
    qualifyingAttempt &&
    now < event.startsAt
  ) {
    return false;
  }

  await tx.paymentAttempt.updateMany({
    where: {
      payment: target,

      status: {
        in: [
          'INITIATED',
          'PROCESSING',
          'UNKNOWN',
        ],
      },
    },

    data: {
      status: 'EXPIRED',

      resolvedAt: now,
    },
  });

  await tx.payment.updateMany({
    where: {
      ...target,

      status: {
        in: [
          'AWAITING_CASH',
          'PROCESSING',
        ],
      },
    },

    data: {
      status: 'EXPIRED',
    },
  });

  const expired =
    await tx.eventRegistration.update({
      where: {
        id: registration.id,
      },

      data: {
        status: 'EXPIRED',

        paymentStatus: 'FAILED',

        endReason:
          'PAYMENT_DEADLINE_EXPIRED',
      },
    });

 await this.lifecycle.appendHistory(tx, {
  registration: expired,
  kind: 'EXPIRED',
  revision: event.revision,
  occurredAt: now,
  reason: 'PAYMENT_DEADLINE_EXPIRED',
  suppressNotification: true,
});

   if (!options.suppressNotification) {
    await notifyEventFinancialTransition(tx, {
      kind:
        unresolvedAttempts.length > 0
          ? 'PAYMENT_PROCESSING_EXPIRED'
          : 'PAYMENT_DEADLINE_EXPIRED',

      registrationId: registration.id,

      transitionId:
        `${registration.id}:${registration.generation}`,

      occurredAt: now,
    });
  }

  return true;
}

  async expireDueRegistrations(
    batchSize = 100,
  ): Promise<number> {
    const limit =
      Math.max(
        1,
        Math.min(batchSize, 100),
      );

    const clock =
      await this.prisma.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;

    const now = clock[0].now;

    /*
     * Select due candidates using database time.
     * Each candidate is revalidated under the
     * event transaction lock.
     */
    const candidates =
      await this.prisma.$queryRaw<
        { id: string }[]
      >`
        SELECT r."id"
        FROM "EventRegistration" r
        JOIN "Event" e
          ON e."id" = r."eventId"

        WHERE r."status" = 'PENDING_PAYMENT'
          AND r."participationType" = 'ATTENDEE'
          AND e."status" = 'PUBLISHED'
          AND e."cancelledAt" IS NULL
          AND e."legacyHistorical" = false
          AND r."paymentDeadlineAt" IS NOT NULL
          AND e."registrationDeadlineAt" IS NOT NULL
          AND e."startsAt" IS NOT NULL

          AND LEAST(
            r."paymentDeadlineAt",
            e."registrationDeadlineAt",
            e."startsAt"
          ) <= ${now}

          AND NOT EXISTS (
            SELECT 1
            FROM "PaymentAttempt" a
            JOIN "Payment" p
              ON p."id" = a."paymentId"

            WHERE p."eventRegistrationId" = r."id"

              AND p."eventRegistrationGeneration"
                = r."generation"

              AND p."status" = 'PROCESSING'

              AND a."status" IN (
                'INITIATED',
                'PROCESSING',
                'UNKNOWN'
              )

              AND a."eventInvalidatedAt" IS NULL

             AND a."initiatedAt" < LEAST(
  r."paymentDeadlineAt",
  e."registrationDeadlineAt",
  e."startsAt",
  a."nominalDeadlineAt",
  COALESCE(
    a."eventEffectiveDeadlineAt",
    a."nominalDeadlineAt"
  )
)

AND LEAST(
  a."processingGraceEndsAt",

  COALESCE(
    a."eventEffectiveGraceEndsAt",
    a."processingGraceEndsAt"
  ),

  LEAST(
    r."paymentDeadlineAt",
    e."registrationDeadlineAt",
    e."startsAt",
    a."nominalDeadlineAt",
    COALESCE(
      a."eventEffectiveDeadlineAt",
      a."nominalDeadlineAt"
    )
  ) + INTERVAL '30 minutes',

  e."startsAt"
) > ${now}

AND e."startsAt" > ${now}
          )

        ORDER BY
          r."paymentDeadlineAt" ASC,
          r."id" ASC

        LIMIT ${limit}
      `;

    let expiredCount = 0;

    for (const candidate of candidates) {
      const expired =
        await this.expireRegistration(
          candidate.id,
        );

      if (expired) {
        expiredCount++;
      }
    }

    return expiredCount;
  }
}
