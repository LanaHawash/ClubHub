import {
  Injectable,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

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
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  isWithinEventPaymentGrace,
} from '../../shared/events/event-payment-time';

import {
  EventOrganizerParticipationService,
} from '../events/event-organizer-participation.service';

import {
  EventRegistrationLifecycleService,
} from '../events/event-registration-lifecycle.service';

import {
  EventPaymentConfirmationService,
} from './event-payment-confirmation.service';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import type {
  VerifiedProviderPaymentEvent,
} from './providers/payment-provider.interface';

import {
  EventPaymentExpirationService,
} from './event-payment-expiration.service';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';

@Injectable()
export class EventPaymentProviderEventsService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly organizerParticipation:
      EventOrganizerParticipationService,

    private readonly lifecycle:
      EventRegistrationLifecycleService,

    private readonly confirmation:
      EventPaymentConfirmationService,

   private readonly expiration:
  EventPaymentExpirationService =
    new EventPaymentExpirationService(
      prisma,
      lifecycle,
      organizerParticipation,
    ),
  ) {}

  async processVerifiedEvent(
    event: VerifiedProviderPaymentEvent,

    payloadDigest: string,

    receivedAt: Date,

    attemptId: string,

    eventId: string,
  ) {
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

        await this.organizerParticipation
          .synchronizeOrganizers(
            tx,
            eventId,
          );

        const attempt =
          await tx.paymentAttempt.findUniqueOrThrow({
            where: {
              id: attemptId,
            },

            include: {
              payment: {
                include: {
                  eventRegistration: true,
                },
              },
            },
          });

        const payment = attempt.payment;

        const registration =
          payment.eventRegistration;

        if (
          !registration ||

          registration.eventId !== eventId ||

          payment.membershipApplicationId !== null ||

          payment.method !== 'ONLINE' ||

          payment.provider !== event.provider ||

          attempt.provider !== event.provider ||

          attempt.providerAttemptRef !==
            event.providerAttemptRef
        ) {
          throw new ConflictException(
            'Invalid event payment target.',
          );
        }

        const existingEvent =
          await tx.paymentProviderEvent.findUnique({
            where: {
              provider_providerEventId: {
                provider: event.provider,

                providerEventId:
                  event.providerEventId,
              },
            },
          });

        if (existingEvent) {
          if (
            existingEvent.payloadDigest !==
              payloadDigest ||

            existingEvent.paymentAttemptId !==
              attempt.id
          ) {
            throw new ConflictException({
              code:
                'PROVIDER_EVENT_IDENTITY_CONFLICT',

              message:
                'Provider event identity conflict.',
            });
          }

          return {
            duplicate: true,

            eventStatus:
              existingEvent.status,

            registrationStatus:
              registration.status,

            paymentStatus:
              payment.status,

            attemptStatus:
              attempt.status,
          };
        }

        if (
          !payment.amount.equals(event.amount) ||

          payment.currency !== event.currency
        ) {
          throw new ConflictException({
            code: 'PAYMENT_AMOUNT_MISMATCH',

            message:
              'Provider payment does not match the stored quote.',
          });
        }

        if (
          event.occurredAt < attempt.initiatedAt ||

          event.occurredAt > receivedAt
        ) {
          throw new BadRequestException(
            'Invalid provider event chronology.',
          );
        }

        const storedEvent =
          await tx.event.findUnique({
            where: {
              id: eventId,
            },
          });

        if (!storedEvent) {
          throw new NotFoundException(
            'Event not found.',
          );
        }

        await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "Account"
          WHERE "id" = ${registration.accountId}::uuid
          FOR UPDATE
        `;

        const account =
          await tx.account.findUnique({
            where: {
              id: registration.accountId,
            },

            select: {
              role: true,
              status: true,
              universityStudentId: true,
            },
          });

        const capacity =
          await getEventCapacity(
            tx,
            eventId,
            storedEvent.capacity,
          );

        const processedAt =
          await getEventTransactionTime(tx);

        const ledger =
          await tx.paymentProviderEvent.create({
            data: {
              provider: event.provider,

              providerEventId:
                event.providerEventId,

              paymentAttemptId: attempt.id,

              outcome: event.outcome,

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
        };

        const currentGeneration =
          payment.eventRegistrationGeneration ===
            registration.generation;

        const unresolved = [
          'INITIATED',
          'PROCESSING',
          'UNKNOWN',
        ].includes(attempt.status);

        const pendingAttendee =
          currentGeneration &&

          registration.participationType ===
            'ATTENDEE' &&

          registration.status ===
            'PENDING_PAYMENT';

        const alreadyResolved = [
          'SUCCEEDED',
          'REFUNDED',
          'LATE_SUCCESS_REFUND_REQUIRED',
        ].includes(attempt.status);

        if (alreadyResolved) {
          await finishEvent(
            'IGNORED',
            'Payment attempt already resolved.',
          );

          return {
            duplicate: false,
            eventStatus: 'IGNORED',
            registrationStatus:
              registration.status,
            paymentStatus:
              payment.status,
            attemptStatus:
              attempt.status,
          };
        }

        if (
          attempt.providerEventAt &&

          event.occurredAt <
            attempt.providerEventAt &&

          event.outcome !== 'SUCCEEDED'
        ) {
          await finishEvent(
            'IGNORED',
            'Older provider event.',
          );

          return {
            duplicate: false,
            eventStatus: 'IGNORED',
            attemptStatus: attempt.status,
          };
        }

        const evidence = {
          providerEventAt:
            event.occurredAt,

          receivedAt,

          providerPayloadDigest:
            payloadDigest,
        };

        /*
         * UNKNOWN is not definitive failure.
         * Do not permit another payment attempt.
         */
        if (event.outcome === 'UNKNOWN') {
          if (!unresolved) {
            await finishEvent(
              'IGNORED',
              'Inactive attempt.',
            );

            return {
              duplicate: false,
              eventStatus: 'IGNORED',
            };
          }

          await tx.paymentAttempt.update({
            where: {
              id: attempt.id,
            },

            data: {
              ...evidence,
              status: 'UNKNOWN',
            },
          });

          await finishEvent(
            'APPLIED',
            'Payment outcome remains unresolved.',
          );

          return {
            duplicate: false,
            eventStatus: 'APPLIED',
            paymentStatus: payment.status,
            attemptStatus: 'UNKNOWN',
          };
        }

        /*
         * Definitive failure permits retry only
         * when normal payment rules still allow it.
         */
        if (event.outcome === 'FAILED') {

          if (!unresolved) {
            await finishEvent(
              'IGNORED',
              'Inactive attempt.',
            );

            return {
              duplicate: false,
              eventStatus: 'IGNORED',
            };
          }

          await tx.paymentAttempt.update({
            where: {
              id: attempt.id,
            },

            data: {
              ...evidence,

              status: 'FAILED',

              failureCode:
                event.failureCode ??
                'PROVIDER_PAYMENT_FAILED',

              resolvedAt: processedAt,
            },
          });

          if (payment.status === 'PROCESSING') {
            await tx.payment.update({
              where: {
                id: payment.id,
              },

              data: {
                status: 'FAILED',
              },
            });
          }

          if (pendingAttendee) {
            await tx.eventRegistration.update({
              where: {
                id: registration.id,
              },

              data: {
                paymentStatus: 'FAILED',
              },
            });
          }

          if (pendingAttendee) {
            await this.expiration.expireUnderEventLock(
                tx,
                registration.id,
            );
            }

            await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'ONLINE_PAYMENT_FAILED',

    registrationId:
      registration.id,

    transitionId:
      attempt.id,

    occurredAt:
      processedAt,
  },
);
          await finishEvent(
            'APPLIED',
            'Definitive payment failure recorded.',
          );

          return {
            duplicate: false,
            eventStatus: 'APPLIED',
            attemptStatus: 'FAILED',
            paymentStatus: 'FAILED',
          };
        }

        /*
         * A verified capture must be accounted for
         * even when it cannot confirm attendance.
         */
        const requireRefund = async (
          reason: string,

          capacityConflict = false,
        ) => {
          await tx.paymentAttempt.update({
            where: {
              id: attempt.id,
            },

            data: {
              ...evidence,

              status:
                'LATE_SUCCESS_REFUND_REQUIRED',

              resolvedAt: processedAt,

              failureMessageSafe: reason,
            },
          });

          await tx.payment.update({
            where: {
              id: payment.id,
            },

            data: {
              status: 'REFUND_REQUIRED',
            },
          });

         const refund =
         await tx.eventRefund.upsert({
            where: {
              paymentId: payment.id,
            },

            update: {},

            create: {
              paymentId: payment.id,

              registrationId:
                registration.id,

              generation:
                payment.eventRegistrationGeneration!,

             reason:
              storedEvent.status === 'CANCELLED' ||
              storedEvent.cancelledAt !== null
                ? 'EVENT_CANCELLED'
                : capacityConflict
                  ? 'CAPACITY'
                  : 'LATE_CAPTURE',

              amount: payment.amount,

              currency: payment.currency,

              method: payment.method,

              status: 'REQUIRED',

              idempotencyKey:
                `event-refund:${payment.id}`,

              requestedAt: processedAt,
            },
          });

          await notifyEventFinancialTransition(
            tx,

            {
              kind:
                'PAYMENT_REFUND_REQUIRED',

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

          if (
            pendingAttendee &&
            capacityConflict
          ) {
            const cancelled =
              await tx.eventRegistration.update({
                where: {
                  id: registration.id,
                },

                data: {
                  status: 'CANCELLED',

                  paymentStatus: 'FAILED',

                  cancelledAt: processedAt,

                  endReason: 'CAPACITY_FILLED',
                },
              });

            await this.lifecycle.appendHistory(
              tx,
              {
                registration: cancelled,

                kind: 'CANCELLED',

                revision:
                  storedEvent.revision,

                occurredAt: processedAt,

                reason: 'CAPACITY_FILLED',
              },
            );
          }

if (
  pendingAttendee &&
  !capacityConflict &&
  !otherLivePayment
) {
  await this.expiration.expireUnderEventLock(
    tx,
    registration.id,
  );
}

          await finishEvent(
            'RECONCILIATION_REQUIRED',
            reason,
          );

          return {
            duplicate: false,

            eventStatus:
              'RECONCILIATION_REQUIRED',

            attemptStatus:
              'LATE_SUCCESS_REFUND_REQUIRED',

            paymentStatus:
              'REFUND_REQUIRED',

            refundRequired: true,

            reason,
          };
        };

        const otherLivePayment =
          await tx.payment.findFirst({
            where: {
              eventRegistrationId:
                registration.id,

              eventRegistrationGeneration:
                registration.generation,

              id: {
                not: payment.id,
              },

              status: {
                in: [
                  'AWAITING_CASH',
                  'PROCESSING',
                  'CONFIRMED',
                ],
              },
            },

            select: {
              id: true,
            },
          });

        if (
          !currentGeneration ||

          !pendingAttendee ||

          !unresolved ||

          payment.status !== 'PROCESSING' ||

          otherLivePayment
        ) {
          return requireRefund(
            'Successful capture for an inactive payment.',
          );
        }

        if (
          !payment.amount.equals(
            registration.amountDue,
          ) ||

          payment.currency !==
            registration.currency
        ) {
          return requireRefund(
            'Registration quote mismatch.',
          );
        }

        if (
          attempt.eventInvalidatedAt ||

          capacity.isFull
        ) {
          return requireRefund(
            'Payment lost its capacity entitlement.',

            attempt.eventInvalidationReason ===
              'CAPACITY_FILLED' ||
              capacity.isFull,
          );
        }

        if (
          storedEvent.status !== 'PUBLISHED' ||

          storedEvent.cancelledAt ||

          storedEvent.legacyHistorical ||

          !storedEvent.registrationOpen ||

          !storedEvent.startsAt ||

          !storedEvent.registrationDeadlineAt ||

          !registration.paymentDeadlineAt
        ) {
          return requireRefund(
            'Event no longer accepts payment fulfillment.',
          );
        }

        if (
          !account ||

          account.status !== 'ACTIVE' ||

          account.role !== 'STUDENT' ||

          !account.universityStudentId
        ) {
          return requireRefund(
            'Student account is no longer active.',
          );
        }

      const effectiveNominalCutoff = new Date(
  Math.min(
    attempt.nominalDeadlineAt.getTime(),

    (
      attempt.eventEffectiveDeadlineAt ??
      attempt.nominalDeadlineAt
    ).getTime(),

    registration.paymentDeadlineAt.getTime(),

    storedEvent.registrationDeadlineAt.getTime(),

    storedEvent.startsAt.getTime(),
  ),
);

const effectiveGraceEndsAt = new Date(
  Math.min(
    attempt.processingGraceEndsAt.getTime(),

    (
      attempt.eventEffectiveGraceEndsAt ??
      attempt.processingGraceEndsAt
    ).getTime(),

    effectiveNominalCutoff.getTime() +
      30 * 60 * 1000,

    storedEvent.startsAt.getTime(),
  ),
);

if (
  attempt.initiatedAt >=
    effectiveNominalCutoff ||

  !isWithinEventPaymentGrace(
    event.occurredAt,

    effectiveGraceEndsAt,

    storedEvent.startsAt,
  ) ||

  !isWithinEventPaymentGrace(
    processedAt,

    effectiveGraceEndsAt,

    storedEvent.startsAt,
  )
) {
  return requireRefund(
    'Payment confirmation cutoff has passed.',
  );
}
        const confirmed =
          await this.confirmation.confirm(
            tx,
            {
              registration,

              payment,

              confirmedAt: processedAt,

              confirmedByAccountId: null,
            },
          );

        await tx.paymentAttempt.update({
          where: {
            id: attempt.id,
          },

          data: {
            ...evidence,

            status: 'SUCCEEDED',

            resolvedAt: processedAt,
          },
        });


        if (!confirmed.alreadyConfirmed) {
  await notifyEventFinancialTransition(
    tx,

    {
      kind:
        'ONLINE_PAYMENT_CONFIRMED',

      registrationId:
        confirmed.registration.id,

      transitionId:
        confirmed.payment.id,

      occurredAt:
        processedAt,
    },
  );
}
        await finishEvent(
          'APPLIED',
          'Online event payment confirmed.',
        );

        return {
          duplicate: false,

          eventStatus: 'APPLIED',

          registrationStatus:
            confirmed.registration.status,

          paymentStatus:
            confirmed.payment.status,

          attemptStatus:
            'SUCCEEDED',
        };
            },
    ),
  );
  }
}