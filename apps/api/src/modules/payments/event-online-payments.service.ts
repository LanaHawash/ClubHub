import {
  Injectable,
  Inject,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import {
  Prisma,
  Payment,
  PaymentAttempt,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  assertEventPaymentInitiationAllowed,
  assertEventPaymentMatchesQuote,
  eventPaymentConflict,
} from '../../shared/events/event-payment-rules';

import {
  calculateEventPaymentGraceDeadline,
  isWithinEventPaymentGrace,
} from '../../shared/events/event-payment-time';

import {
  EventOrganizerParticipationService,
} from '../events/event-organizer-participation.service';

import {
  ONLINE_PAYMENT_PROVIDER,
} from './providers/payment-provider.interface';

import type {
  OnlinePaymentProvider,
} from './providers/payment-provider.interface';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';


@Injectable()
export class EventOnlinePaymentsService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly organizerParticipation:
      EventOrganizerParticipationService,

    @Inject(ONLINE_PAYMENT_PROVIDER)
    private readonly provider:
      OnlinePaymentProvider,
  ) {}

  private async assertActiveStudent(
    tx: Prisma.TransactionClient,
    accountId: string,
  ) {
    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,
          status: true,
          universityStudentId: true,
        },
      });

    if (
      !account ||
      account.role !== 'STUDENT' ||
      account.status !== 'ACTIVE' ||
      !account.universityStudentId
    ) {
      throw new ForbiddenException(
        'An active student account is required.',
      );
    }
  }

  private serialize(
    payment: Payment,

    attempt: PaymentAttempt,

    existingAttempt: boolean,
  ) {
    return {
      registrationId:
        payment.eventRegistrationId,

      generation:
        payment.eventRegistrationGeneration,

      registrationStatus:
        'PENDING_PAYMENT',

      paymentId: payment.id,

      attemptId: attempt.id,

      graceEndsAt:
        attempt.eventEffectiveGraceEndsAt ??
        attempt.processingGraceEndsAt,

      payment: {
        id: payment.id,
        method: payment.method,
        provider: payment.provider,
        status: payment.status,
        amount: payment.amount.toFixed(2),
        currency: payment.currency,
      },

      attempt: {
        id: attempt.id,
        status: attempt.status,
        initiatedAt: attempt.initiatedAt,
        nominalDeadlineAt:
          attempt.nominalDeadlineAt,

        processingGraceEndsAt:
          attempt.processingGraceEndsAt,

          eventEffectiveDeadlineAt:
        attempt.eventEffectiveDeadlineAt ??
        attempt.nominalDeadlineAt,

      eventEffectiveGraceEndsAt:
        attempt.eventEffectiveGraceEndsAt ??
        attempt.processingGraceEndsAt,

        invalidatedAt:
          attempt.eventInvalidatedAt,
      },

      existingAttempt,
    };
  }

  async initiateOnlinePayment(
    accountId: string,
    registrationId: string,
  ) {
    /*
     * Only the deterministic local provider is
     * supported by this transaction implementation.
     *
     * A real gateway requires a separate durable
     * initiation workflow outside database locks.
     */
    if (this.provider.name !== 'SIMULATED') {
      eventPaymentConflict(
        'PAYMENT_PROVIDER_NOT_SUPPORTED',
        'The online payment provider is unavailable.',
      );
    }

   const result =
  await withEventTransactionRetry(
    () => this.prisma.$transaction(
        async tx => {
          await this.assertActiveStudent(
            tx,
            accountId,
          );

          const initial =
            await tx.eventRegistration.findFirst({
              where: {
                id: registrationId,
                accountId,
              },

              select: {
                eventId: true,
              },
            });

          if (!initial) {
            throw new NotFoundException(
              'Event registration not found.',
            );
          }

          await lockEventWithClubs(
            tx,
            initial.eventId,
          );

          await this.organizerParticipation
            .synchronizeOrganizers(
              tx,
              initial.eventId,
            );

          await tx.$queryRaw<{ id: string }[]>`
            SELECT "id"
            FROM "Account"
            WHERE "id" = ${accountId}::uuid
            FOR UPDATE
          `;

          await this.assertActiveStudent(
            tx,
            accountId,
          );

          const registration =
            await tx.eventRegistration
              .findFirstOrThrow({
                where: {
                  id: registrationId,
                  accountId,
                },
              });

          if (
            registration.participationType ===
            'ORGANIZER'
          ) {
            return {
              kind: 'ORGANIZER_CONFLICT' as const,
            };
          }

          const event =
            await tx.event.findUniqueOrThrow({
              where: {
                id: registration.eventId,
              },
            });

          const capacity =
            await getEventCapacity(
              tx,
              event.id,
              event.capacity,
            );

          const now =
            await getEventTransactionTime(tx);

          const target = {
            eventRegistrationId:
              registration.id,

            eventRegistrationGeneration:
              registration.generation,
          };

          const unresolved =
            await tx.paymentAttempt.findFirst({
              where: {
                payment: target,

                status: {
                  in: [
                    'INITIATED',
                    'PROCESSING',
                    'UNKNOWN',
                    'LATE_SUCCESS_REFUND_REQUIRED',
                  ],
                },
              },

              include: {
                payment: true,
              },
            });

          if (unresolved) {
            assertEventPaymentMatchesQuote(
              registration,
              unresolved.payment,
            );

            const effectiveDeadline = new Date(
  Math.min(
    unresolved.nominalDeadlineAt.getTime(),

    unresolved.eventEffectiveDeadlineAt
      ?.getTime() ??
      unresolved.nominalDeadlineAt.getTime(),

    registration.paymentDeadlineAt
      ?.getTime() ??
      Number.POSITIVE_INFINITY,

    event.registrationDeadlineAt
      ?.getTime() ??
      Number.POSITIVE_INFINITY,

    event.startsAt
      ?.getTime() ??
      Number.POSITIVE_INFINITY,
  ),
);

const effectiveGrace = new Date(
  Math.min(
    unresolved.processingGraceEndsAt.getTime(),

    unresolved.eventEffectiveGraceEndsAt
      ?.getTime() ??
      unresolved.processingGraceEndsAt.getTime(),

    effectiveDeadline.getTime() +
      30 * 60 * 1000,

    event.startsAt
      ?.getTime() ??
      Number.POSITIVE_INFINITY,
  ),
);

            if (
              unresolved.eventInvalidatedAt ||
              unresolved.status ===
                'LATE_SUCCESS_REFUND_REQUIRED' ||
              registration.status !==
                'PENDING_PAYMENT' ||
              event.status !== 'PUBLISHED' ||
              event.cancelledAt ||
              event.legacyHistorical ||
              capacity.isFull ||
             !event.startsAt ||

!event.registrationDeadlineAt ||

          !registration.paymentDeadlineAt ||

          unresolved.initiatedAt >=
            effectiveDeadline ||

          !isWithinEventPaymentGrace(
            now,

            effectiveGrace,

            event.startsAt,
          )
            ) {
              eventPaymentConflict(
                'PAYMENT_ALREADY_PROCESSING',
                'A previous payment must be resolved before starting another.',
              );
            }

            return {
              kind: 'SUCCESS' as const,

              response: this.serialize(
                unresolved.payment,
                unresolved,
                true,
              ),
            };
          }

          assertEventPaymentInitiationAllowed(
            event,
            registration,
            now,
            capacity.isFull,
          );

          const unresolvedRefund =
            await tx.eventRefund.findFirst({
              where: {
                registrationId:
                  registration.id,

                status: {
                  in: [
                    'REQUIRED',
                    'PROCESSING',
                    'FAILED',
                  ],
                },
              },

              select: {
                id: true,
              },
            });

          if (unresolvedRefund) {
            eventPaymentConflict(
              'PREVIOUS_REFUND_UNRESOLVED',
              'An existing refund must be resolved first.',
            );
          }

          const existingLivePayment =
            await tx.payment.findFirst({
              where: {
                ...target,

                status: {
                  in: [
                    'AWAITING_CASH',
                    'PROCESSING',
                    'CONFIRMED',
                    'REFUND_REQUIRED',
                  ],
                },
              },
            });

          if (existingLivePayment) {
            eventPaymentConflict(
              'PAYMENT_METHOD_ALREADY_SELECTED',
              'Another payment is already active for this registration.',
            );
          }

         const payment =
            await tx.payment.create({
                data: {
                ...target,

                method: 'ONLINE',

                provider: this.provider.name,

                status: 'PROCESSING',

                amount: registration.amountDue,

                currency: registration.currency,
                },
            });

         const nominalDeadlineAt = new Date(
            Math.min(
                registration.paymentDeadlineAt!.getTime(),

                event.registrationDeadlineAt!.getTime(),

                event.startsAt!.getTime(),
            ),
);

          const processingGraceEndsAt =
            calculateEventPaymentGraceDeadline(
              nominalDeadlineAt,
              event.startsAt!,
            );

          const attempt =
            await tx.paymentAttempt.create({
              data: {
                paymentId: payment.id,

                provider:
                  this.provider.name,

                status: 'INITIATED',

                idempotencyKey:
                  randomUUID(),

                initiatedAt: now,

                nominalDeadlineAt,

                processingGraceEndsAt,
              },
            });

          const providerResult =
            await this.provider.initiatePayment({
              paymentId: payment.id,

              attemptId: attempt.id,

              idempotencyKey:
                attempt.idempotencyKey,

              amount:
                registration.amountDue.toFixed(2),

              currency:
                registration.currency,

              nominalDeadlineAt,

              processingGraceEndsAt,
            });

          if (
            providerResult.provider !==
              this.provider.name ||
            providerResult.status !==
              'PROCESSING' ||
            !providerResult.providerPaymentId ||
            !providerResult.providerAttemptRef
          ) {
            eventPaymentConflict(
              'INVALID_PROVIDER_RESPONSE',
              'Unexpected payment provider response.',
            );
          }

          if (
            payment.providerPaymentId &&
            payment.providerPaymentId !==
              providerResult.providerPaymentId
          ) {
            eventPaymentConflict(
              'PROVIDER_REFERENCE_MISMATCH',
              'Payment provider reference mismatch.',
            );
          }

          const processingPayment =
            await tx.payment.update({
              where: {
                id: payment.id,
              },

              data: {
                providerPaymentId:
                  providerResult.providerPaymentId,
              },
            });

          const processingAttempt =
            await tx.paymentAttempt.update({
              where: {
                id: attempt.id,
              },

              data: {
                status: 'PROCESSING',

                providerAttemptRef:
                  providerResult.providerAttemptRef,
              },
            });

          await tx.eventRegistration.update({
            where: {
              id: registration.id,
            },

            data: {
              paymentStatus: 'PENDING',
            },
          });

          await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'ONLINE_PAYMENT_PROCESSING',

    registrationId:
      registration.id,

    transitionId:
      processingAttempt.id,

    occurredAt:
      now,
  },
);

          return {
            kind: 'SUCCESS' as const,

            response: this.serialize(
              processingPayment,
              processingAttempt,
              false,
            ),
          };
        },

                {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
    );

    if (result.kind === 'ORGANIZER_CONFLICT') {
      eventPaymentConflict(
        'ORGANIZER_PAYMENT_FORBIDDEN',
        'Organizer participation does not require payment.',
      );
    }

    return result.response;
  }
}