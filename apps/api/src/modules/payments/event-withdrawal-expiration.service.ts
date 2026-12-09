import {
  Injectable,
  Logger,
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
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

@Injectable()
export class EventWithdrawalExpirationService {
  private readonly logger =
    new Logger(
      EventWithdrawalExpirationService.name,
    );

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async expireUnderEventLock(
    tx: Prisma.TransactionClient,

    eventId: string,
  ): Promise<number> {
    const now =
      await getEventTransactionTime(tx);

    const event =
      await tx.event.findUnique({
        where: {
          id: eventId,
        },
      });

    if (
      !event ||

      event.status !== 'PUBLISHED' ||

      event.cancelledAt ||

      event.legacyHistorical
    ) {
      return 0;
    }

    const withdrawals =
      await tx.eventWithdrawalRequest.findMany({
        where: {
          registration: {
            eventId,

            participationType: 'ATTENDEE',

            status: 'CONFIRMED',
          },

          kind: 'VOLUNTARY',

          status: {
            in: [
              'REQUESTED',
              'APPROVED',
            ],
          },
        },

        include: {
          registration: true,

          refunds: true,
        },

        orderBy: [
          {
            requestedAt: 'asc',
          },

          {
            id: 'asc',
          },
        ],
      });

    let expired = 0;

    for (const withdrawal of withdrawals) {
      const registration =
        withdrawal.registration;

      if (
        registration.generation !==
          withdrawal.generation ||

        registration.paymentStatus !== 'PAID'
      ) {
        continue;
      }

      const deadlines = [
        withdrawal.deadlineAt,

        event.registrationDeadlineAt,

        event.startsAt,

        registration.paymentDeadlineAt,
      ].filter(
        (deadline): deadline is Date =>
          deadline !== null,
      );

      const cutoff = new Date(
        Math.min(
          ...deadlines.map(
            deadline =>
              deadline.getTime(),
          ),
        ),
      );

      if (now < cutoff) {
        continue;
      }

      /*
       * Unanswered ordinary requests expire.
       */
      if (
        withdrawal.status === 'REQUESTED'
      ) {
        if (withdrawal.refunds.length !== 0) {
          this.logger.warn(
            `Withdrawal ${withdrawal.id} has unexpected refund evidence.`,
          );

          continue;
        }

        await tx.eventWithdrawalRequest.update({
          where: {
            id: withdrawal.id,
          },

          data: {
            status: 'EXPIRED',
          },
        });

        await notifyEventFinancialTransition(tx, {
          kind: 'WITHDRAWAL_EXPIRED',
          registrationId: withdrawal.registrationId,
          withdrawalId: withdrawal.id,
          transitionId: withdrawal.id,
          occurredAt: now,
        });

        expired++;

        continue;
      }

      /*
       * Approved online obligations remain
       * recoverable and available for settlement.
       */
      if (
        withdrawal.refunds.length !== 1
      ) {
        this.logger.warn(
          `Approved withdrawal ${withdrawal.id} has ambiguous refund evidence.`,
        );

        continue;
      }

      const refund =
        withdrawal.refunds[0];

      if (
        refund.method !== 'IN_PERSON' ||

        refund.reason !== 'VOLUNTARY' ||

        refund.status !== 'REQUIRED' ||

        refund.registrationId !==
          registration.id ||

        refund.generation !==
          withdrawal.generation
      ) {
        continue;
      }

      const payment =
        await tx.payment.findUnique({
          where: {
            id: refund.paymentId,
          },
        });

      if (
        !payment ||

        payment.method !== 'IN_PERSON' ||

        payment.provider !== 'MANUAL' ||

        payment.status !== 'CONFIRMED' ||

        !payment.confirmedAt ||

        payment.membershipApplicationId !== null ||

        payment.eventRegistrationId !==
          registration.id ||

        payment.eventRegistrationGeneration !==
          withdrawal.generation ||

        !refund.amount.eq(payment.amount) ||

        refund.currency !== payment.currency ||

        !refund.amount.gt(0)
      ) {
        this.logger.warn(
          `Refund ${refund.id} requires financial reconciliation.`,
        );

        continue;
      }

      /*
       * The student did not collect the cash.
       *
       * Expire only the withdrawal and refund
       * obligation. Preserve payment, registration,
       * invitation and occupied capacity.
       */
      await tx.eventRefund.update({
        where: {
          id: refund.id,
        },

        data: {
          status: 'EXPIRED',
        },
      });

      await tx.eventWithdrawalRequest.update({
        where: {
          id: withdrawal.id,
        },

        data: {
          status: 'EXPIRED',
        },
      });

      await notifyEventFinancialTransition(tx, {
        kind: 'WITHDRAWAL_EXPIRED',
        registrationId: withdrawal.registrationId,
        withdrawalId: withdrawal.id,
        transitionId: withdrawal.id,
        occurredAt: now,
      });

      expired++;
    }

    return expired;
  }

  async expireEventWithdrawals(
    eventId: string,
  ): Promise<number> {
    return withEventTransactionRetry(
      () => this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(
            tx,
            eventId,
          );

          return this.expireUnderEventLock(
            tx,
            eventId,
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

  async expireDueWithdrawals(
    batchSize = 100,
  ): Promise<number> {
    const now =
      await getEventTransactionTime(
        this.prisma,
      );

    const withdrawals =
      await this.prisma.eventWithdrawalRequest.findMany({
        where: {
          kind: 'VOLUNTARY',

          AND: [
            {
              OR: [
                {
                  status: 'REQUESTED',
                },

                {
                  status: 'APPROVED',

                  refunds: {
                    some: {
                      method: 'IN_PERSON',

                      reason: 'VOLUNTARY',

                      status: 'REQUIRED',
                    },
                  },
                },
              ],
            },

            {
              OR: [
                {
                  deadlineAt: {
                    lte: now,
                  },
                },

                {
                  registration: {
                    paymentDeadlineAt: {
                      lte: now,
                    },
                  },
                },

                {
                  registration: {
                    event: {
                      registrationDeadlineAt: {
                        lte: now,
                      },
                    },
                  },
                },

                {
                  registration: {
                    event: {
                      startsAt: {
                        lte: now,
                      },
                    },
                  },
                },
              ],
            },
          ],

          registration: {
            participationType: 'ATTENDEE',

            status: 'CONFIRMED',

            event: {
              status: 'PUBLISHED',

              cancelledAt: null,

              legacyHistorical: false,
            },
          },
        },

        select: {
          registration: {
            select: {
              eventId: true,
            },
          },
        },

        orderBy: [
          {
            deadlineAt: 'asc',
          },

          {
            id: 'asc',
          },
        ],

        take: Math.max(
          1,
          Math.min(batchSize, 100),
        ),
      });

    const eventIds = [
      ...new Set(
        withdrawals.map(
          withdrawal =>
            withdrawal.registration.eventId,
        ),
      ),
    ];

    let expired = 0;

    for (const eventId of eventIds) {
      try {
        expired +=
          await this.expireEventWithdrawals(
            eventId,
          );
      } catch {
        this.logger.warn(
          `Withdrawal expiration failed for event ${eventId}.`,
        );
      }
    }

    return expired;
  }
}
