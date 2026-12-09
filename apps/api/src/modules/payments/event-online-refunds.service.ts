import {
  Injectable,
  Inject,
  ForbiddenException,
  NotFoundException,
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
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  eventPaymentConflict,
} from '../../shared/events/event-payment-rules';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  EventOrganizerParticipationService,
} from '../events/event-organizer-participation.service';

import {
  ONLINE_REFUND_PROVIDER,
} from './providers/payment-provider.interface';

import type {
  OnlineRefundProvider,
} from './providers/payment-provider.interface';

import { createHash, randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';


@Injectable()
export class EventOnlineRefundsService {
  private recoveryCursor: { requestedAt: Date; id: string } | null = null;
  private readonly logger =
    new Logger(EventOnlineRefundsService.name);

  constructor(
    private readonly prisma: PrismaService,

    private readonly config: ConfigService,
    private readonly adminAssignments:
      ClubAdminAssignmentsService,

    private readonly organizers:
      EventOrganizerParticipationService,

    @Inject(ONLINE_REFUND_PROVIDER)
    private readonly provider:
      OnlineRefundProvider,
  ) {}

  private async assertPrimaryAdministrator(
    tx: Prisma.TransactionClient,
    clubId: string,
    accountId: string,
  ) {
    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "Account"
      WHERE "id" = ${accountId}::uuid
      FOR UPDATE
    `;

    const assignment =
      await this.adminAssignments.assertCanManageClub(
        clubId,
        accountId,
        tx,
      );

    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "ClubAdminAssignment"
      WHERE "id" = ${assignment.id}::uuid
      FOR UPDATE
    `;

    const current =
      await tx.clubAdminAssignment.findUniqueOrThrow({
        where: {
          id: assignment.id,
        },
      });

    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "BoardAppointment"
      WHERE "id" =
        ${current.boardAppointmentId}::uuid
      FOR UPDATE
    `;

    await this.adminAssignments.assertCanManageClub(
      clubId,
      accountId,
      tx,
    );
  }

  private assertSimulationAvailable(): void {
  const environment =
    this.config.get<string>('NODE_ENV');

  const enabled =
    this.config.get<string>(
      'ENABLE_PAYMENT_SIMULATION',
    ) === 'true';

  if (
    !enabled ||

    (
      environment !== 'development' &&
      environment !== 'test'
    ) ||

    this.provider.name !== 'SIMULATED'
  ) {
    throw new NotFoundException(
      'Online refund simulation is unavailable.',
    );
  }
}


 async initiateOrRetryRefund(
  eventId: string,

  refundId: string,

  administratorAccountId: string,
) {
  return this.executeRefund(
    eventId,

    refundId,

    {
      kind: 'ADMINISTRATOR',

      accountId:
        administratorAccountId,
    },
  );
}

private async executeRefund(
  eventId: string,

  refundId: string,

  authorization:
    | {
        kind: 'ADMINISTRATOR';

        accountId: string;
      }
    | {
        kind: 'SYSTEM';
      },
) {
  this.assertSimulationAvailable();

    return withEventTransactionRetry(
      () => this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(
            tx,
            eventId,
          );

          const event =
            await tx.event.findUniqueOrThrow({
              where: {
                id: eventId,
              },
            });

         if (
  authorization.kind === 'ADMINISTRATOR'
) {
  await this.adminAssignments.assertCanManageClub(
    event.clubId,

    authorization.accountId,

    tx,
  );
}

          await this.organizers.synchronizeOrganizers(
            tx,
            eventId,
          );

          const refund =
            await tx.eventRefund.findFirst({
              where: {
                id: refundId,

                registration: {
                  eventId,
                },
              },

              include: {
                registration: true,

                withdrawalRequest: true,

                payment: true,
              },
            });

          if (!refund) {
            throw new NotFoundException(
              'Event refund not found.',
            );
          }

          const registration =
            refund.registration;

          const payment =
            refund.payment;

         if (
  authorization.kind === 'ADMINISTRATOR'
) {
  if (
    registration.accountId ===
      authorization.accountId
  ) {
    throw new ForbiddenException({
      code: 'SELF_CONFIRMATION_FORBIDDEN',

      message:
        'Administrators cannot initiate their own refunds.',
    });
  }

  await this.assertPrimaryAdministrator(
    tx,

    event.clubId,

    authorization.accountId,
  );
} else {
  /*
   * Internal recovery is permitted only for
   * guaranteed, independently established
   * financial obligations.
   */
  if (
    refund.reason !== 'EVENT_CANCELLED' &&

    refund.reason !== 'MATERIAL_CHANGE'
  ) {
    throw new ForbiddenException({
      code: 'SYSTEM_REFUND_NOT_ALLOWED',

      message:
        'This refund requires administrator authorization.',
    });
  }

  if (
    refund.reason === 'EVENT_CANCELLED' &&

    (
      event.status !== 'CANCELLED' ||

      !event.cancelledAt ||

      !event.cancelledByAccountId
    )
  ) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',

      'Valid event cancellation evidence is required.',
    );
  }

  /*
   * System recovery starts only uninitiated
   * persistent obligations.
   */
  if (
    refund.status !== 'REQUIRED' ||

    refund.providerRefundRef !== null ||

    refund.currentOperationId !== null
  ) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',

      'This refund is not awaiting initial system recovery.',
    );
  }
}

          if (
            refund.method !== 'ONLINE' ||

            payment.method !== 'ONLINE' ||

            payment.provider !== 'SIMULATED' ||

            !payment.providerPaymentId
          ) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'This refund is not an eligible simulated online refund.',
            );
          }

          if (
            payment.membershipApplicationId !== null ||

            payment.eventRegistrationId !==
              refund.registrationId ||

            payment.eventRegistrationGeneration !==
              refund.generation ||

            !refund.amount.eq(payment.amount) ||

            refund.currency !== payment.currency ||

            !refund.amount.gt(0)
          ) {
            return eventPaymentConflict(
              'PAYMENT_AMOUNT_MISMATCH',
              'Refund evidence does not match the original payment.',
            );
          }

          if (
            refund.status === 'COMPLETED' &&
            payment.status === 'REFUNDED'
          ) {
            return {
              refundId: refund.id,

              status: refund.status,

              registrationId:
                registration.id,

              alreadyCompleted: true,

              existingRefund: true,
            };
          }

          if (
            payment.status !== 'CONFIRMED' &&

            payment.status !== 'REFUND_REQUIRED'
          ) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'The original payment is not refundable.',
            );
          }

          const capturedAttempts =
  await tx.paymentAttempt.findMany({
    where: {
      paymentId: payment.id,

      provider: 'SIMULATED',

      status: {
        in: [
          'SUCCEEDED',
          'LATE_SUCCESS_REFUND_REQUIRED',
        ],
      },
    },

    select: {
      id: true,

      providerEventAt: true,
    },

    take: 2,
  });

const capturedAttempt =
  capturedAttempts.length === 1
    ? capturedAttempts[0]
    : null;

          if (!capturedAttempt) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'Verified capture evidence is missing.',
            );
          }

          if (refund.status === 'PROCESSING') {
  if (!refund.providerRefundRef) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',
      'The processing refund requires reconciliation.',
    );
  }

  if (!refund.currentOperationId) {
    /*
     * Recover legacy operation identity only
     * when the initiation evidence is unambiguous.
     */
    const legacyInitiations =
      await tx.paymentProviderEvent.findMany({
        where: {
          provider: 'SIMULATED',

          paymentAttemptId:
            capturedAttempt.id,

          outcome:
            'REFUND_INITIATED',

          status:
            'APPLIED',
        },

        select: {
          providerEventId: true,
        },

        take: 2,
      });

    if (legacyInitiations.length !== 1) {
      return eventPaymentConflict(
        'REFUND_RECONCILIATION_REQUIRED',

        'The existing refund operation cannot be identified safely.',
      );
    }

    const legacyOperationId =
      legacyInitiations[0].providerEventId;

    if (
      !/^internal-refund-initiation:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        legacyOperationId,
      )
    ) {
      return eventPaymentConflict(
        'REFUND_RECONCILIATION_REQUIRED',

        'The existing initiation evidence is invalid.',
      );
    }

    await tx.eventRefund.update({
      where: {
        id: refund.id,
      },

      data: {
        currentOperationId:
          legacyOperationId,
      },
    });
  }

  return {
    refundId: refund.id,

    status: refund.status,

    registrationId:
      registration.id,

    alreadyCompleted: false,

    existingRefund: true,
  };
}

          if (
            refund.status !== 'REQUIRED' &&

            refund.status !== 'FAILED'
          ) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'The refund cannot be initiated.',
            );
          }

          const now =
            await getEventTransactionTime(tx);

          const withdrawal =
            refund.withdrawalRequest;

            if (
            refund.reason === 'EVENT_CANCELLED' &&

            (
                event.status !== 'CANCELLED' ||

                !event.cancelledAt ||

                !event.cancelledByAccountId
            )
            ) {
            return eventPaymentConflict(
                'REFUND_NOT_DUE',

                'The event does not have valid cancellation evidence.',
            );
            }

          if (refund.reason === 'VOLUNTARY') {
            if (
              !withdrawal ||

              withdrawal.kind !== 'VOLUNTARY' ||

              withdrawal.status !== 'APPROVED' ||

              withdrawal.registrationId !==
                registration.id ||

              withdrawal.generation !==
                refund.generation ||

              registration.generation !==
                refund.generation ||

              registration.participationType !==
                'ATTENDEE' ||

              registration.status !== 'CONFIRMED' ||

              registration.paymentStatus !== 'PAID' ||

              event.status !== 'PUBLISHED' ||

              event.cancelledAt ||

              event.legacyHistorical
            ) {
              return eventPaymentConflict(
                'REFUND_NOT_DUE',
                'The voluntary withdrawal is no longer applicable.',
              );
            }

            /*
             * First initiation must occur before
             * the applicable ordinary cutoff.
             *
             * A previously initiated provider refund
             * may require subsequent reconciliation.
             */
           if (!refund.providerRefundRef) {
  /*
   * Recover only an existing, legitimately approved
   * voluntary online withdrawal.
   *
   * This is not permission to create or approve
   * a new withdrawal after the ordinary cutoff.
   */
  if (
    !withdrawal.decidedAt ||

    !withdrawal.decidedById ||

    withdrawal.decidedAt >=
      withdrawal.deadlineAt ||

    withdrawal.requestedAt >
      withdrawal.decidedAt ||

    refund.requestedAt <
      withdrawal.decidedAt ||

    withdrawal.decidedAt > now
  ) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',

      'The refund does not have valid prior approval evidence.',
    );
  }
}
          }else if (
  refund.reason === 'MATERIAL_CHANGE'
) {
  if (
    !withdrawal ||

    withdrawal.kind !== 'MATERIAL_CHANGE' ||

    withdrawal.status !== 'APPROVED' ||

    !withdrawal.revisionId ||

    withdrawal.registrationId !==
      registration.id ||

    withdrawal.generation !==
      refund.generation ||

    registration.generation !==
      refund.generation ||

    registration.participationType !==
      'ATTENDEE' ||

    registration.status !== 'CONFIRMED' ||

    registration.paymentStatus !== 'PAID' ||

    event.status !== 'PUBLISHED' ||

    event.cancelledAt ||

    event.legacyHistorical ||

    !withdrawal.decidedAt ||

    withdrawal.decidedById !==
      withdrawal.requestedById ||

    withdrawal.requestedById !==
      registration.accountId ||

    withdrawal.requestedAt >=
      withdrawal.deadlineAt ||

    withdrawal.requestedAt > now
  ) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',

      'The refund does not have valid material-change withdrawal evidence.',
    );
  }

  const appliedRevision =
    await tx.eventRevision.findFirst({
      where: {
        id:
          withdrawal.revisionId,

        eventId,

        state:
          'APPLIED',

        resolvedAt: {
          not: null,

          lte:
            withdrawal.requestedAt,
        },
      },

      select: {
        id: true,

        proposedRevision: true,
      },
    });

 if (
  !appliedRevision ||

  registration.registeredRevision === null ||

  appliedRevision.proposedRevision <=
    registration.registeredRevision
) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',

      'The refund does not reference an applicable approved material revision.',
    );
  }
}
         else if (
            refund.reason !== 'EVENT_CANCELLED' &&

            refund.reason !== 'ORGANIZER_CONVERSION' &&

            refund.reason !== 'CAPACITY' &&

            refund.reason !== 'LATE_CAPTURE'
          ) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'This refund requires a different settlement workflow.',
            );
          }

          /*
           * The simulator performs no external
           * network operation.
           *
           * This transaction design must not be
           * reused unchanged for a live gateway.
           */
            const initiationEventId = `internal-refund-initiation:${randomUUID()}`;          const initiated =
            await this.provider.initiateRefund({
              refundId: refund.id,
              operationId: initiationEventId,

              paymentId: payment.id,

              providerPaymentId:
                payment.providerPaymentId,

              idempotencyKey:
                refund.idempotencyKey,

              amount:
                refund.amount.toFixed(2),

              currency: refund.currency,
            });

          if (
            initiated.provider !== 'SIMULATED' ||
            initiated.operationId !== initiationEventId ||

            initiated.status !== 'PROCESSING' ||

            !initiated.providerRefundRef ||

            (
              refund.providerRefundRef !== null &&

              refund.providerRefundRef !==
                initiated.providerRefundRef
            )
          ) {
            return eventPaymentConflict(
              'REFUND_PROVIDER_MISMATCH',
              'The provider returned inconsistent refund evidence.',
            );
          }
        const initiatedAt =
  await getEventTransactionTime(tx);
const initiationDigest =
  createHash('sha256')
    .update(
      JSON.stringify({
        refundId: refund.id,
        operationId: initiationEventId,
        paymentId: payment.id,

        providerRefundRef:
          initiated.providerRefundRef,

        amount:
          refund.amount.toFixed(2),

        currency: refund.currency,

        initiatedAt:
          initiatedAt.toISOString(),
      }),
    )
    .digest('hex');

await tx.paymentProviderEvent.create({
  data: {
    provider: 'SIMULATED',

    providerEventId:
      initiationEventId,

    paymentAttemptId:
      capturedAttempt.id,

    outcome:
      'REFUND_INITIATED',

    status:
      'APPLIED',

    payloadDigest:
      initiationDigest,

    providerOccurredAt:
      initiatedAt,

    receivedAt:
      initiatedAt,

    processedAt:
      initiatedAt,

    processingNote:
      `Internal refund initiation: ${refund.id}`,
  },
});

          const processing =
            await tx.eventRefund.update({
              where: {
                id: refund.id,
              },

              data: {
                status: 'PROCESSING',

                providerRefundRef:
                  initiated.providerRefundRef,

                  currentOperationId:
                initiationEventId,

                lastErrorSafe: null,
              },
            });

            await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'ONLINE_REFUND_PROCESSING',

    registrationId:
      registration.id,

    refundId:
      processing.id,

    transitionId:
      initiationEventId,

    occurredAt:
      initiatedAt,
  },
);

          return {
            refundId: processing.id,

            status: processing.status,

            registrationId:
              registration.id,

            alreadyCompleted: false,

            existingRefund: false,
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
    );
  }

  async recoverApprovedRefunds(
    batchSize = 100,
  ): Promise<number> {
    const environment =
      this.config.get<string>('NODE_ENV');

    const enabled =
      this.config.get<string>(
        'ENABLE_PAYMENT_SIMULATION',
      ) === 'true';

    if (
      !enabled ||
      (
        environment !== 'development' &&
        environment !== 'test'
      ) ||
      this.provider.name !== 'SIMULATED'
    ) {
      return 0;
    }

    const cursor = this.recoveryCursor;
    const refunds =
      await this.prisma.eventRefund.findMany({
        where: {
         method: 'ONLINE',

        status: 'REQUIRED',

        providerRefundRef: null,

        currentOperationId: null,

          ...(cursor ? {
            OR: [
              { requestedAt: { gt: cursor.requestedAt } },
              { requestedAt: cursor.requestedAt, id: { gt: cursor.id } },
            ],
          } : {}),

          payment: {
            provider: 'SIMULATED',
          },

         AND: [
  {
    OR: [
      {
        reason: 'VOLUNTARY',

        withdrawalRequest: {
          is: {
            kind: 'VOLUNTARY',

            status: 'APPROVED',

            decidedById: {
              not: null,
            },
          },
        },
      },

      {
        reason: 'EVENT_CANCELLED',

        registration: {
          event: {
            status: 'CANCELLED',

            cancelledAt: {
              not: null,
            },

            cancelledByAccountId: {
              not: null,
            },
          },
        },
      },

      {
        reason: 'MATERIAL_CHANGE',

        withdrawalRequest: {
          is: {
            kind: 'MATERIAL_CHANGE',

            status: 'APPROVED',

            revisionId: {
              not: null,
            },

            decidedAt: {
              not: null,
            },

            decidedById: {
              not: null,
            },
          },
        },
      },
    ],
  },
],
        },

        select: {
          id: true,
          requestedAt: true,
          reason: true,
          registration: {
            select: {
              eventId: true,
              event: { select: { clubId: true } },
            },
          },
          withdrawalRequest: {
            select: {
              decidedById: true,
            },
          },
        },

        orderBy: [
          {
            requestedAt: 'asc',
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

    if (refunds.length === 0) {
      this.recoveryCursor = null;
      return 0;
    }

    const lastRefund = refunds[refunds.length - 1];
    this.recoveryCursor = { requestedAt: lastRefund.requestedAt, id: lastRefund.id };

    let recovered = 0;

for (const refund of refunds) {
  /*
   * Guaranteed cancellation and material-change
   * obligations must not depend on the existence
   * of an effective club administrator.
   */
  if (
    refund.reason === 'EVENT_CANCELLED' ||

    refund.reason === 'MATERIAL_CHANGE'
  ) {
    try {
      const result =
        await this.executeRefund(
          refund.registration.eventId,

          refund.id,

          {
            kind: 'SYSTEM',
          },
        );

      if (
        result.status === 'PROCESSING' &&

        !result.existingRefund
      ) {
        recovered++;
      }
    } catch {
      this.logger.warn(
        `System recovery could not initiate guaranteed refund ${refund.id}. Reconciliation remains required.`,
      );
    }

    continue;
  }

  /*
   * Ordinary voluntary refunds retain
   * their existing administrator workflow.
   */
  const originalApproverId =
    refund.withdrawalRequest?.decidedById;

      const assignments =
        await this.prisma.clubAdminAssignment.findMany({
          where: {
            clubId:
              refund.registration.event.clubId,
          },

          select: {
            accountId: true,
          },
        });

      const candidateAccountIds = [
        ...new Set([
          ...(originalApproverId
            ? [originalApproverId]
            : []),

          ...assignments.map(
            assignment =>
              assignment.accountId,
          ),
        ]),
      ];

      let handled = false;

      for (const accountId of candidateAccountIds) {
        try {
          /*
           * The normal initiation workflow rechecks
           * effective administrator authorization
           * under the event transaction lock.
           */
          const result =
            await this.initiateOrRetryRefund(
              refund.registration.eventId,

              refund.id,

              accountId,
            );

          if (
            result.status === 'PROCESSING' &&
            !result.existingRefund
          ) {
            recovered++;
          }

          handled = true;

          break;
        } catch {
          /*
           * Try another administrator without
           * modifying the original approval evidence.
           */
          continue;
        }
      }

      if (!handled) {
        this.logger.warn(
          `Automatic recovery could not initiate refund ${refund.id}. Authorized reconciliation remains required.`,
        );
      }
    }

    return recovered;
  }
}