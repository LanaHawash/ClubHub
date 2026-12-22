import {
  Injectable,
  Inject,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { createHash } from 'node:crypto';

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
  lockProviderEventIdentity,
} from '../../shared/membership/membership-lock';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  eventPaymentConflict,
} from '../../shared/events/event-payment-rules';

import {
  EventRegistrationLifecycleService,
} from '../events/event-registration-lifecycle.service';


import {
  ONLINE_REFUND_PROVIDER,
} from './providers/payment-provider.interface';

import type {
  OnlineRefundProvider,
  SignedProviderPaymentEvent,
} from './providers/payment-provider.interface';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';

@Injectable()
export class EventRefundProviderEventsService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly config: ConfigService,

    private readonly lifecycle:
      EventRegistrationLifecycleService,


    @Inject(ONLINE_REFUND_PROVIDER)
    private readonly provider:
      OnlineRefundProvider,
  ) {}

 async processSignedEvent(
  signedEvent: SignedProviderPaymentEvent,

  options?: {
    automaticSimulation?: boolean;
  },
) {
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
        'Refund simulation is unavailable.',
      );
    }

    /*
     * Verify authenticity before trusting
     * any provider-supplied financial data.
     */
    const event =
      this.provider.verifyRefundEvent(
        signedEvent,
      );

    if (
      event.providerEventId.startsWith(
        'internal-refund-initiation:',
      )
    ) {
      throw new BadRequestException(
        'Reserved provider event identifier.',
      );
    }

    const payloadDigest =
      createHash('sha256')
        .update(
          signedEvent.payload,
          'utf8',
        )
        .digest('hex');

    const receiptClock =
      await this.prisma.$queryRaw<
        { now: Date }[]
      >`
        SELECT clock_timestamp() AS now
      `;

    const receivedAt =
      receiptClock[0].now;

    const initialRefunds =
      await this.prisma.eventRefund.findMany({
        where: {
          providerRefundRef:
            event.providerRefundRef,

          method: 'ONLINE',

          payment: {
            provider: event.provider,
          },
        },

        include: {
          registration: {
            select: {
              eventId: true,
            },
          },
        },

        take: 2,
      });

    if (initialRefunds.length === 0) {
      throw new NotFoundException(
        'Online refund not found.',
      );
    }

    if (initialRefunds.length !== 1) {
      throw new ConflictException(
        'Ambiguous provider refund reference.',
      );
    }

    const initialRefund =
      initialRefunds[0];

    const eventId =
      initialRefund.registration.eventId;

    return withEventTransactionRetry(
      () => this.prisma.$transaction(
        async tx => {
          await lockProviderEventIdentity(
            tx,
            event.provider,
            event.providerEventId,
          );

          await lockEventWithClubs(
            tx,
            eventId,
          );


          const refund =
            await tx.eventRefund.findUniqueOrThrow({
              where: {
                id: initialRefund.id,
              },

              include: {
                registration: {
                  include: {
                    event: true,
                  },
                },

                payment: true,

                withdrawalRequest: true,
              },
            });

          const registration =
            refund.registration;

          const payment =
            refund.payment;

            if (options?.automaticSimulation) {
  if (
    this.config.get<string>('NODE_ENV') !==
      'development' ||

    this.config.get<string>(
      'ENABLE_AUTOMATIC_REFUND_SIMULATION',
    ) !== 'true' ||

    event.outcome !== 'SUCCEEDED' ||

    refund.status !== 'PROCESSING' ||

    refund.currentOperationId !==
      event.operationId ||

    refund.lastErrorSafe !== null
  ) {
    return {
      refundId: refund.id,

      duplicate: false,

      eventStatus: 'IGNORED' as const,

      refundStatus: refund.status,

      paymentStatus: payment.status,

      registrationStatus: registration.status,
    };
  }
}

          if (
            registration.eventId !== eventId ||

            refund.method !== 'ONLINE' ||

            payment.method !== 'ONLINE' ||

            payment.provider !== event.provider ||

            refund.providerRefundRef !==
              event.providerRefundRef ||

            payment.membershipApplicationId !== null ||

            payment.eventRegistrationId !==
              refund.registrationId ||

            payment.eventRegistrationGeneration !==
              refund.generation
          ) {
            return eventPaymentConflict(
              'REFUND_PROVIDER_MISMATCH',
              'The provider refund target is invalid.',
            );
          }

          if (
            !refund.amount.gt(0) ||

            !refund.amount.eq(payment.amount) ||

            !refund.amount.eq(event.amount) ||

            refund.currency !== payment.currency ||

            refund.currency !== event.currency
          ) {
            return eventPaymentConflict(
              'PAYMENT_AMOUNT_MISMATCH',
              'Refund evidence does not match the captured payment.',
            );
          }

          const capturedAttempts =
            await tx.paymentAttempt.findMany({
              where: {
                paymentId: payment.id,

                provider: event.provider,

                status: {
                  in: [
                    'SUCCEEDED',

                    'LATE_SUCCESS_REFUND_REQUIRED',

                    'REFUNDED',
                  ],
                },
              },

              take: 2,
            });

          if (capturedAttempts.length !== 1) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'Unambiguous captured payment evidence is required.',
            );
          }

          const attempt =
            capturedAttempts[0];

          const existing =
            await tx.paymentProviderEvent.findUnique({
              where: {
                provider_providerEventId: {
                  provider: event.provider,

                  providerEventId:
                    event.providerEventId,
                },
              },
            });

          if (existing) {
  if (
    existing.payloadDigest !==
      payloadDigest ||

    existing.paymentAttemptId !==
      attempt.id ||

    existing.outcome !==
      `REFUND_${event.outcome}`
  ) {
    return eventPaymentConflict(
      'PROVIDER_EVENT_IDENTITY_CONFLICT',
      'This provider event ID has already been used.',
    );
  }

  /*
   * Applied and ignored callbacks are terminal.
   *
   * A verified successful refund that previously
   * required reconciliation may be reevaluated
   * under the same transaction locks.
   */
  const canReconcile =
    existing.status ===
      'RECONCILIATION_REQUIRED' &&

    event.outcome === 'SUCCEEDED';

  if (!canReconcile) {
    return {
      refundId: refund.id,

      duplicate: true,

      eventStatus:
        existing.status,

      refundStatus:
        refund.status,

      paymentStatus:
        payment.status,

      registrationStatus:
        registration.status,
    };
  }
}
const originalReceivedAt =
  existing?.receivedAt ?? receivedAt;
          if (
            event.occurredAt > originalReceivedAt ||

            event.occurredAt < refund.requestedAt ||

            (
              attempt.providerEventAt &&

              event.occurredAt <
                attempt.providerEventAt
            )
          ) {
            throw new BadRequestException(
              'Invalid refund event chronology.',
            );
          }

          const firstInitiation =
            await tx.paymentProviderEvent.findFirst({
              where: {
                paymentAttemptId: attempt.id,

                outcome:
                  'REFUND_INITIATED',
              },

              orderBy: [
                {
                  providerOccurredAt: 'asc',
                },

                {
                  id: 'asc',
                },
              ],
            });

          const latestInitiation =
            await tx.paymentProviderEvent.findFirst({
              where: {
                paymentAttemptId: attempt.id,

                outcome:
                  'REFUND_INITIATED',
              },

              orderBy: [
                {
                  providerOccurredAt: 'desc',
                },

                {
                  id: 'desc',
                },
              ],
            });

            const callbackInitiation =
  await tx.paymentProviderEvent.findUnique({
    where: {
      provider_providerEventId: {
        provider: event.provider,

        providerEventId:
          event.operationId,
      },
    },
  });

if (
  !callbackInitiation ||

  callbackInitiation.paymentAttemptId !==
    attempt.id ||

  callbackInitiation.outcome !==
    'REFUND_INITIATED' ||

  callbackInitiation.status !==
    'APPLIED'
) {
  return eventPaymentConflict(
    'REFUND_PROVIDER_MISMATCH',

    'The refund operation does not belong to this captured payment.',
  );
}

if (
  event.occurredAt <
  callbackInitiation.providerOccurredAt
) {
  throw new BadRequestException(
    'Refund outcome predates its associated operation.',
  );
}

          if (
            !firstInitiation ||

            !latestInitiation ||

            event.occurredAt <
              firstInitiation.providerOccurredAt
          ) {
            throw new BadRequestException(
              'Refund outcome predates provider initiation.',
            );
          }

          const processedAt =
            await getEventTransactionTime(tx);

          const ledger =
  existing ??
  await tx.paymentProviderEvent.create({
    data: {
      provider: event.provider,

      providerEventId:
        event.providerEventId,

      paymentAttemptId:
        attempt.id,

      outcome:
        `REFUND_${event.outcome}`,

      payloadDigest,

      providerOccurredAt:
        event.occurredAt,

      receivedAt,
    },
  });
       const finishEvent = async (
            status:
              | 'APPLIED'
              | 'IGNORED'
              | 'RECONCILIATION_REQUIRED',

            note: string,
          ) => {
            await tx.paymentProviderEvent.update({
              where: {
                id: ledger.id,
              },

              data: {
                status,
                processedAt,
                processingNote: note,
              },
            });

            if (status === 'RECONCILIATION_REQUIRED') {
              await notifyEventFinancialTransition(tx, {
                kind: 'REFUND_RECONCILIATION_REQUIRED',
                registrationId: registration.id,
                refundId: refund.id,
                transitionId: refund.id,
                occurredAt: processedAt,
              });
            }
          };

          const result = async (
            eventStatus:
              | 'APPLIED'
              | 'IGNORED'
              | 'RECONCILIATION_REQUIRED',
          ) => {
            const current =
              await tx.eventRefund.findUniqueOrThrow({
                where: {
                  id: refund.id,
                },

                include: {
                  payment: true,

                  registration: true,
                },
              });

            return {
              refundId: current.id,

              duplicate: existing !== null,
              reprocessed: existing !== null,

              eventStatus,

              refundStatus:
                current.status,

              paymentStatus:
                current.payment.status,

              registrationStatus:
                current.registration.status,
            };
          };

          /*
           * A completed refund is financially terminal.
           */
          if (
  refund.status === 'COMPLETED'
) {
  await finishEvent(
    'IGNORED',

    'Refund already completed.',
  );

  return result('IGNORED');
}

          if (
            refund.status !== 'PROCESSING' &&

            refund.status !== 'FAILED'
          ) {
            await finishEvent(
              'RECONCILIATION_REQUIRED',
              'Refund is not in a provider settlement state.',
            );

            return result(
              'RECONCILIATION_REQUIRED',
            );
          }

          if (
            payment.status !== 'CONFIRMED' &&

            payment.status !== 'REFUND_REQUIRED'
          ) {
            await finishEvent(
              'RECONCILIATION_REQUIRED',
              'Original payment is not in a refundable state.',
            );

            return result(
              'RECONCILIATION_REQUIRED',
            );
          }

          /*
           * Old failure or unknown outcomes cannot
           * overwrite a newer refund initiation.
           *
           * Verified successful repayment still
           * requires reconciliation even when late.
           */
         if (
  event.outcome !== 'SUCCEEDED' &&

 event.operationId !==
  refund.currentOperationId
) {
  await finishEvent(
    'IGNORED',

    'Outcome belongs to a previous refund operation.',
  );

  return result('IGNORED');
}

          const latestOutcome =
            await tx.paymentProviderEvent.findFirst({
              where: {
                paymentAttemptId: attempt.id,

                status: 'APPLIED',

                outcome: {
                  in: [
                    'REFUND_FAILED',

                    'REFUND_UNKNOWN',

                    'REFUND_SUCCEEDED',
                  ],
                },
              },

              orderBy: [
                {
                  providerOccurredAt: 'desc',
                },

                {
                  id: 'desc',
                },
              ],
            });

          if (
            event.outcome !== 'SUCCEEDED' &&

            latestOutcome &&

            event.occurredAt <
              latestOutcome.providerOccurredAt
          ) {
            await finishEvent(
              'IGNORED',
              'Older provider refund outcome.',
            );

            return result('IGNORED');
          }

          /*
           * UNKNOWN is not definitive failure.
           * It must not enable duplicate repayment.
           */
          if (event.outcome === 'UNKNOWN') {
            if (
              refund.status !== 'PROCESSING'
            ) {
              await finishEvent(
                'IGNORED',
                'Refund is not actively processing.',
              );

              return result('IGNORED');
            }

            await tx.eventRefund.update({
              where: {
                id: refund.id,
              },

              data: {
                lastErrorSafe:
                  'Provider refund outcome remains unknown.',
              },
            });

            await finishEvent(
              'APPLIED',
              'Refund remains unresolved.',
            );

            return result('APPLIED');
          }

          /*
           * Failure preserves the obligation and
           * does not release voluntary attendee capacity.
           */
          if (event.outcome === 'FAILED') {
            if (
              refund.status !== 'PROCESSING'
            ) {
              await finishEvent(
                'IGNORED',
                'Refund is already awaiting retry.',
              );

              return result('IGNORED');
            }

            await tx.eventRefund.update({
  where: {
    id: refund.id,
  },

  data: {
    status: 'FAILED',

    lastErrorSafe:
      'Provider refund failed. Retry is required.',
  },
});

await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'ONLINE_REFUND_FAILED',

    registrationId:
      registration.id,

    refundId:
      refund.id,

    transitionId:
      refund.currentOperationId ??
      `legacy-refund:${refund.id}`,

    occurredAt:
      processedAt,
  },
);

await finishEvent(
  'APPLIED',
  'Definitive refund failure recorded.',
);

return result('APPLIED');

          }

          /*
           * Verified successful repayment.
           *
           * Reconcile against the original generation,
           * never against unrelated newer participation.
           */
          const currentGeneration =
            registration.generation ===
              refund.generation;

         const voluntary =
            refund.reason === 'VOLUNTARY';

            const materialChange =
            refund.reason === 'MATERIAL_CHANGE';

            const attendanceWithdrawal =
            voluntary || materialChange;

            const withdrawal =
            refund.withdrawalRequest;

          if (
            attendanceWithdrawal &&

            (
                !withdrawal ||

                withdrawal.kind !==
                (
                    materialChange
                    ? 'MATERIAL_CHANGE'
                    : 'VOLUNTARY'
                ) ||

              withdrawal.status !== 'APPROVED' ||

              withdrawal.registrationId !==
                registration.id ||

              withdrawal.generation !==
                refund.generation ||

              !currentGeneration ||

              registration.participationType !==
                'ATTENDEE' ||

              registration.status !== 'CONFIRMED' ||

              registration.paymentStatus !== 'PAID'
            )
          ) {
            await finishEvent(
              'RECONCILIATION_REQUIRED',
              'Attendance withdrawal refund lifecycle requires reconciliation.',            );

            return result(
              'RECONCILIATION_REQUIRED',
            );
          }


          if (materialChange) {
  if (
    !withdrawal ||

    !withdrawal.revisionId ||

    !withdrawal.decidedAt ||

    withdrawal.decidedById !==
      withdrawal.requestedById ||

    withdrawal.requestedById !==
      registration.accountId ||

    withdrawal.requestedAt >=
      withdrawal.deadlineAt
  ) {
    await finishEvent(
      'RECONCILIATION_REQUIRED',

      'Material-change refund entitlement evidence is invalid.',
    );

    return result(
      'RECONCILIATION_REQUIRED',
    );
  }

  const appliedRevision =
    await tx.eventRevision.findFirst({
      where: {
        id:
          withdrawal.revisionId,

        eventId:
          registration.eventId,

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
        await finishEvent(
        'RECONCILIATION_REQUIRED',

        'The refund does not reference an applicable approved material revision.',
        );

        return result(
        'RECONCILIATION_REQUIRED',
        );
    }
    }

          /*
           * Financial completion is recorded only
           * after verified provider success.
           */
          await tx.eventRefund.update({
            where: {
              id: refund.id,
            },

            data: {
              status: 'COMPLETED',

              completedAt:
                processedAt,

              completedById:
                null,

              lastErrorSafe:
                null,
            },
          });

          await tx.payment.update({
            where: {
              id: payment.id,
            },

            data: {
              status: 'REFUNDED',
            },
          });

          await tx.paymentAttempt.update({
            where: {
              id: attempt.id,
            },

            data: {
              status: 'REFUNDED',

              refundReference:
                refund.providerRefundRef,
            },
          });

          if (attendanceWithdrawal) {
  const endReason =
    materialChange
      ? 'MATERIAL_CHANGE_WITHDRAWAL'
      : 'VOLUNTARY_WITHDRAWAL';

    const cancelled =
    await tx.eventRegistration.update({
                where: {
                  id: registration.id,
                },

                data: {
                  status: 'CANCELLED',

                  paymentStatus:
                    'REFUNDED',

                  cancelledAt:
                    processedAt,

                 endReason,
                },
              });

            await tx.eventInvitation.updateMany({
              where: {
                registrationId:
                  registration.id,

                generation:
                  refund.generation,

                revokedAt: null,
              },

              data: {
                revokedAt:
                  processedAt,
              },
            });

            await this.lifecycle.appendHistory(
              tx,

              {
                registration:
                  cancelled,

                kind:
                  'CANCELLED',

                revision:
                  registration.event.revision,

                occurredAt:
                  processedAt,

                reason:endReason,
              },
            );
          } else if (
            currentGeneration &&

            registration.participationType ===
              'ATTENDEE' &&

            (
              registration.status ===
                'CANCELLED' ||

              registration.status ===
                'EXPIRED'
            )
          ) {
            const otherOutstandingPayment =
              await tx.payment.findFirst({
                where: {
                  eventRegistrationId:
                    registration.id,

                  eventRegistrationGeneration:
                    refund.generation,

                  id: {
                    not: payment.id,
                  },

                  status: {
                    in: [
                      'CONFIRMED',

                      'PROCESSING',

                      'REFUND_REQUIRED',
                    ],
                  },
                },

                select: {
                  id: true,
                },
              });

            if (!otherOutstandingPayment) {
              await tx.eventRegistration.update({
                where: {
                  id: registration.id,
                },

                data: {
                  paymentStatus:
                    'REFUNDED',
                },
              });
            }
          }

          if (
            withdrawal &&

            withdrawal.status === 'APPROVED'
          ) {
            await tx.eventWithdrawalRequest.update({
              where: {
                id: withdrawal.id,
              },

              data: {
                status:
                  'COMPLETED',

                completedAt:
                  processedAt,
              },
            });
          }

         await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'ONLINE_REFUND_COMPLETED',

    registrationId:
      registration.id,

    refundId:
      refund.id,

    transitionId:
      refund.id,

    occurredAt:
      processedAt,
  },
);

        await finishEvent(
          'APPLIED',
          'Verified online refund completed.',
        );

        return result('APPLIED');
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
    );
  }
}
