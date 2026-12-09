import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  Event,
  EventRegistration,
  Payment,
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
  assertPendingPaidAttendee,
  eventPaymentConflict,
} from '../../shared/events/event-payment-rules';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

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
  EventPaymentExpirationService,
} from './event-payment-expiration.service';


import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';


@Injectable()
export class EventPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adminAssignments:
      ClubAdminAssignmentsService,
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

  private serializePayment(payment: Payment) {
    return {
      id: payment.id,
      registrationId: payment.eventRegistrationId,
      generation: payment.eventRegistrationGeneration,
      method: payment.method,
      status: payment.status,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      createdAt: payment.createdAt,
      confirmedAt: payment.confirmedAt,
      confirmedByAccountId:
        payment.confirmedByAccountId,
    };
  }

  private async assertActiveStudent(
    tx: Prisma.TransactionClient,
    accountId: string,
  ) {
    const account = await tx.account.findUnique({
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

  private async lockAccount(
    tx: Prisma.TransactionClient,
    accountId: string,
  ) {
    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "Account"
      WHERE "id" = ${accountId}::uuid
      FOR UPDATE
    `;
  }

  private async assertPrimaryAdministrator(
    tx: Prisma.TransactionClient,
    clubId: string,
    accountId: string,
  ) {
    await this.lockAccount(tx, accountId);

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

    const record =
      await tx.clubAdminAssignment.findUniqueOrThrow({
        where: {
          id: assignment.id,
        },
      });

    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "BoardAppointment"
      WHERE "id" = ${record.boardAppointmentId}::uuid
      FOR UPDATE
    `;

    await this.adminAssignments.assertCanManageClub(
      clubId,
      accountId,
      tx,
    );
  }

  private async withTransactionRetry<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await operation();
      } catch (error) {
        if (
          !(error instanceof
            Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2034' ||
          attempt === 3
        ) {
          throw error;
        }

        await new Promise<void>(resolve => {
          setTimeout(resolve, attempt * 25);
        });
      }
    }

    throw new Error(
      'Event payment transaction retry limit exceeded.',
    );
  }

  /**
   * Selects cash payment without reserving a seat.
   */
  async selectCashPayment(
    accountId: string,
    registrationId: string,
  ) {
    const result =
      await this.withTransactionRetry(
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

            await this.lockAccount(
              tx,
              accountId,
            );

            await this.assertActiveStudent(
              tx,
              accountId,
            );

            const registration =
              await tx.eventRegistration.findFirstOrThrow({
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

            assertEventPaymentInitiationAllowed(
              event,
              registration,
              now,
              capacity.isFull,
            );

            const target = {
              eventRegistrationId: registration.id,
              eventRegistrationGeneration:
                registration.generation,
            };

            const unresolvedAttempt =
              await tx.paymentAttempt.findFirst({
                where: {
                  payment: {
                    ...target,
                  },
                  status: {
                    in: [
                      'INITIATED',
                      'PROCESSING',
                      'UNKNOWN',
                      'LATE_SUCCESS_REFUND_REQUIRED',
                    ],
                  },
                },
                select: {
                  id: true,
                },
              });

            if (unresolvedAttempt) {
              eventPaymentConflict(
                'PAYMENT_ALREADY_PROCESSING',
                'An online payment remains unresolved.',
              );
            }

            const unresolvedRefund =
              await tx.eventRefund.findFirst({
                where: {
                  registrationId: registration.id,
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

            const existing =
              await tx.payment.findFirst({
                where: {
                  ...target,
                  method: 'IN_PERSON',
                  provider: 'MANUAL',
                  status: 'AWAITING_CASH',
                },
              });

            if (existing) {
              assertEventPaymentMatchesQuote(
                registration,
                existing,
              );

              return {
                kind: 'SUCCESS' as const,
                payment:
                  this.serializePayment(existing),
                registrationStatus:
                  registration.status,
                paymentDeadlineAt:
                  registration.paymentDeadlineAt,
              };
            }

            const conflictingPayment =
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

            if (conflictingPayment) {
              eventPaymentConflict(
                'PAYMENT_ALREADY_EXISTS',
                'Another active payment already exists.',
              );
            }

            const payment =
              await tx.payment.create({
                data: {
                  ...target,
                  method: 'IN_PERSON',
                  provider: 'MANUAL',
                  status: 'AWAITING_CASH',
                  amount: registration.amountDue,
                  currency: registration.currency,
                },
              });

              await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'CASH_PAYMENT_SELECTED',

    registrationId:
      registration.id,

    transitionId:
      payment.id,

    occurredAt:
      payment.createdAt,
  },
);

            if (
              registration.paymentStatus ===
              'FAILED'
            ) {
              await tx.eventRegistration.update({
                where: {
                  id: registration.id,
                },
                data: {
                  paymentStatus: 'PENDING',
                },
              });
            }

            return {
              kind: 'SUCCESS' as const,
              payment:
                this.serializePayment(payment),
              registrationStatus:
                registration.status,
              paymentDeadlineAt:
                registration.paymentDeadlineAt,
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

    const { kind: _kind, ...response } = result;

    return response;
  }

  private async reconcileReceivedCash(
    tx: Prisma.TransactionClient,

    event: Event,

    registration: EventRegistration,

    payment: Payment,

    administratorAccountId: string,

    now: Date,
  ) {
    if (
      payment.membershipApplicationId !== null ||

      payment.eventRegistrationId !==
        registration.id ||

      payment.eventRegistrationGeneration === null ||

      payment.eventRegistrationGeneration >
        registration.generation ||

      payment.method !== 'IN_PERSON' ||

      payment.provider !== 'MANUAL' ||

      !payment.amount.gt(0) ||

      payment.currency !== 'ILS'
    ) {
      return eventPaymentConflict(
        'PAYMENT_TARGET_MISMATCH',

        'The original cash payment evidence is invalid.',
      );
    }

    /*
     * A historical payment retains its original
     * amount and registration generation.
     *
     * Do not compare an old payment with a newer
     * registration generation's quote.
     */
    const currentGeneration =
      registration.generation ===
        payment.eventRegistrationGeneration;

    if (
      currentGeneration &&

      registration.participationType === 'ATTENDEE'
    ) {
      assertEventPaymentMatchesQuote(
        registration,
        payment,
      );
    }

    const existingRefund =
      await tx.eventRefund.findUnique({
        where: {
          paymentId: payment.id,
        },
      });

    /*
     * Never create another obligation for a
     * receipt that was previously recorded.
     */
    if (
      payment.status === 'REFUND_REQUIRED' ||

      payment.status === 'REFUNDED'
    ) {
      if (
        !existingRefund ||

        !payment.confirmedAt ||

        !payment.confirmedByAccountId ||

        existingRefund.registrationId !==
          registration.id ||

        existingRefund.generation !==
          payment.eventRegistrationGeneration ||

        existingRefund.method !== 'IN_PERSON' ||

        !existingRefund.amount.eq(payment.amount) ||

        existingRefund.currency !== payment.currency
      ) {
        return eventPaymentConflict(
          'REFUND_RECONCILIATION_REQUIRED',

          'Existing cash receipt evidence requires reconciliation.',
        );
      }

      return {
        kind: 'SUCCESS' as const,

        payment:
          this.serializePayment(payment),

        registrationId:
          registration.id,

        registrationStatus:
          registration.status,

        paymentStatus:
          registration.paymentStatus,

        alreadyConfirmed: true,

        refundRequired:
          existingRefund.status !== 'COMPLETED',

        refundId:
          existingRefund.id,
      };
    }

    if (
      payment.status !== 'AWAITING_CASH' &&

      payment.status !== 'EXPIRED'
    ) {
      return eventPaymentConflict(
        'PAYMENT_NOT_CONFIRMABLE',

        'The original cash payment cannot be reconciled.',
      );
    }

    if (existingRefund) {
      return eventPaymentConflict(
        'REFUND_RECONCILIATION_REQUIRED',

        'Unexpected existing refund evidence.',
      );
    }

    const refundReason =
      event.cancelledAt ||
      event.status === 'CANCELLED'
        ? 'EVENT_CANCELLED' as const

        : registration.participationType === 'ORGANIZER'
          ? 'ORGANIZER_CONVERSION' as const

          : 'LATE_CAPTURE' as const;

    const received =
      await tx.payment.update({
        where: {
          id: payment.id,
        },

        data: {
          status: 'REFUND_REQUIRED',

          confirmedAt: now,

          confirmedByAccountId:
            administratorAccountId,
        },
      });

    const refund =
      await tx.eventRefund.create({
        data: {
          paymentId:
            payment.id,

          registrationId:
            registration.id,

          generation:
            payment.eventRegistrationGeneration,

          reason:
            refundReason,

          amount:
            payment.amount,

          currency:
            payment.currency,

          method: 'IN_PERSON',

          status: 'REQUIRED',

          requestedAt: now,

          idempotencyKey:
            `event-refund:${payment.id}`,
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
      now,
  },
);

await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'CASH_REFUND_DUE',

    registrationId:
      registration.id,

    refundId:
      refund.id,

    transitionId:
      refund.id,

    occurredAt:
      now,
  },
);

    /*
     * Reconciliation does not grant participation.
     * Preserve cancellation, expiration, organizer
     * participation and newer generations.
     */
    return {
      kind: 'SUCCESS' as const,

      payment:
        this.serializePayment(received),

      registrationId:
        registration.id,

      registrationStatus:
        registration.status,

      paymentStatus:
        registration.paymentStatus,

      alreadyConfirmed: false,

      refundRequired: true,

      refundId:
        refund.id,
    };
  }

  /**
   * Confirms cash payment and attendee participation
   * in one transaction.
   */
  async confirmCashPayment(
    administratorAccountId: string,
    eventId: string,
    paymentId: string,
    cashReceived = false,
  ) {
    const result =
      await this.withTransactionRetry(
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

            // Check authorization before exposing
            // individual payment information.
            await this.adminAssignments
              .assertCanManageClub(
                event.clubId,
                administratorAccountId,
                tx,
              );

            await this.organizerParticipation
              .synchronizeOrganizers(
                tx,
                eventId,
              );

            const payment =
              await tx.payment.findFirst({
                where: {
                  id: paymentId,
                  method: 'IN_PERSON',
                  provider: 'MANUAL',
                  membershipApplicationId: null,
                  eventRegistration: {
                    is: {
                      eventId,
                    },
                  },
                },
                include: {
                  eventRegistration: true,
                },
              });

            if (
              !payment ||
              !payment.eventRegistration
            ) {
              throw new NotFoundException(
                'Event cash payment not found.',
              );
            }

            const registration =
              payment.eventRegistration;

            if (
              registration.accountId ===
              administratorAccountId
            ) {
              throw new ForbiddenException({
                code:
                  'SELF_CONFIRMATION_FORBIDDEN',
                message:
                  'Administrators cannot confirm their own event payments.',
              });
            }

            // Lock both identities deterministically.
            const accountIds = [
              administratorAccountId,
              registration.accountId,
            ].sort();

            for (const accountId of accountIds) {
              await this.lockAccount(
                tx,
                accountId,
              );
            }

            await this.assertPrimaryAdministrator(
              tx,
              event.clubId,
              administratorAccountId,
            );

            if (cashReceived) {
              const receiptTime =
                await getEventTransactionTime(tx);

              const currentGeneration =
                payment.eventRegistrationGeneration ===
                  registration.generation;

              const alreadyReconciled =
                payment.status === 'REFUND_REQUIRED' ||

                payment.status === 'REFUNDED';

              const historicalOrUnavailable =
                !currentGeneration ||

                registration.participationType !==
                  'ATTENDEE' ||

                registration.status !==
                  'PENDING_PAYMENT' ||

                payment.status === 'EXPIRED' ||

                event.status !== 'PUBLISHED' ||

                event.cancelledAt !== null ||

                event.legacyHistorical ||

                !event.registrationOpen ||

                event.registrationFrozenAt !== null ||

                !event.startsAt ||

                receiptTime >= event.startsAt ||

                !event.registrationDeadlineAt ||

                receiptTime >=
                  event.registrationDeadlineAt ||

                !registration.paymentDeadlineAt ||

                receiptTime >=
                  registration.paymentDeadlineAt;

              /*
               * An already confirmed ordinary payment
               * continues through the existing idempotency
               * checks below.
               */
              if (
                alreadyReconciled ||

                (
                  payment.status !== 'CONFIRMED' &&
                  historicalOrUnavailable
                )
              ) {
                return this.reconcileReceivedCash(
                  tx,

                  event,

                  registration,

                  payment,

                  administratorAccountId,

                  receiptTime,
                );
              }
            }

            if (
                registration.participationType ===
                'ORGANIZER'
                ) {
                return {
                    kind: 'ORGANIZER_CONFLICT' as const,
                };
                }


            assertEventPaymentMatchesQuote(
              registration,
              payment,
            );

            if (
              payment.status === 'CONFIRMED' &&
              registration.status === 'CONFIRMED' &&
              registration.paymentStatus === 'PAID'
            ) {
              return {
                kind: 'SUCCESS' as const,
                payment:
                  this.serializePayment(payment),
                registrationId: registration.id,
                registrationStatus:
                  registration.status,
                paymentStatus:
                  registration.paymentStatus,
                alreadyConfirmed: true,
              };
            }



            assertPendingPaidAttendee(
              registration,
            );

            if (
              payment.status !== 'AWAITING_CASH'
            ) {
              eventPaymentConflict(
                'PAYMENT_NOT_CONFIRMABLE',
                'This cash payment is not awaiting confirmation.',
              );
            }

            await this.assertActiveStudent(
              tx,
              registration.accountId,
            );

           const unresolvedRefund =
  await tx.eventRefund.findFirst({
    where: {
      registrationId: registration.id,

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
    'An existing refund must be resolved before cash can be confirmed.',
  );
}

const unresolvedAttempt =
  await tx.paymentAttempt.findFirst({
    where: {
      payment: {
        eventRegistrationId:
          registration.id,

        eventRegistrationGeneration:
          registration.generation,
      },

      status: {
        in: [
          'INITIATED',
          'PROCESSING',
          'UNKNOWN',
          'LATE_SUCCESS_REFUND_REQUIRED',
        ],
      },
    },

    select: {
      id: true,
    },
  });

if (unresolvedAttempt) {
  eventPaymentConflict(
    'PAYMENT_ALREADY_PROCESSING',
    'An online payment must be resolved before cash can be confirmed.',
  );
}

            const capacity =
              await getEventCapacity(
                tx,
                eventId,
                event.capacity,
              );

            const now =
              await getEventTransactionTime(tx);

            /*
             * Validate everything except capacity
             * before handling the final-seat conflict.
             */
            assertEventPaymentInitiationAllowed(
              event,
              registration,
              now,
              false,
            );

            if (capacity.isFull) {
              const updatedPayment =
                await tx.payment.update({
                  where: {
                    id: payment.id,
                  },

                  data: cashReceived
                    ? {
                        status: 'REFUND_REQUIRED',

                        confirmedAt: now,

                        confirmedByAccountId:
                          administratorAccountId,
                      }
                    : {
                        status: 'EXPIRED',
                      },
                });

              const cancelled =
                await tx.eventRegistration.update({
                  where: {
                    id: registration.id,
                  },

                  data: {
                    status: 'CANCELLED',

                    paymentStatus: 'FAILED',

                    cancelledAt: now,

                    endReason:
                      'CAPACITY_FILLED',
                  },
                });

              await tx.eventInvitation.updateMany({
                where: {
                  registrationId:
                    registration.id,

                  generation:
                    registration.generation,

                  revokedAt: null,
                },

                data: {
                  revokedAt: now,
                },
              });

              await this.lifecycle.appendHistory(
                tx,

                {
                  registration: cancelled,

                  kind: 'CANCELLED',

                  revision: event.revision,

                  occurredAt: now,

                  reason:
                    'CAPACITY_FILLED',

                  actorId:
                    administratorAccountId,
                },
              );

              if (!cashReceived) {
                return {
                  kind: 'CAPACITY_CONFLICT' as const,
                };
              }

              /*
               * Cash was physically received, but no seat
               * can be assigned. Preserve the receipt and
               * create exactly one full-refund obligation.
               */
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
                      registration.generation,

                    reason: 'CAPACITY',

                    amount:
                      payment.amount,

                    currency:
                      payment.currency,

                    method: 'IN_PERSON',

                    status: 'REQUIRED',

                    requestedAt: now,

                    idempotencyKey:
                      `event-refund:${payment.id}`,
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
      now,
  },
);

await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'CASH_REFUND_DUE',

    registrationId:
      registration.id,

    refundId:
      refund.id,

    transitionId:
      refund.id,

    occurredAt:
      now,
  },
);

              return {
                kind: 'SUCCESS' as const,

                payment:
                  this.serializePayment(updatedPayment),

                registrationId:
                  cancelled.id,

                registrationStatus:
                  cancelled.status,

                paymentStatus:
                  cancelled.paymentStatus,

                alreadyConfirmed: false,

                refundRequired: true,

                refundId:
                  refund.id,
              };
            }

            const confirmed =
              await this.confirmation.confirm(
                tx,
                {
                  registration,
                  payment,
                  confirmedAt: now,
                  confirmedByAccountId:
                    administratorAccountId,
                },
              );

              if (!confirmed.alreadyConfirmed) {
  await notifyEventFinancialTransition(
    tx,

    {
      kind:
        'CASH_PAYMENT_CONFIRMED',

      registrationId:
        confirmed.registration.id,

      transitionId:
        confirmed.payment.id,

      occurredAt:
        now,
    },
  );
}

            return {
              kind: 'SUCCESS' as const,
              payment:
                this.serializePayment(
                  confirmed.payment,
                ),
              registrationId:
                confirmed.registration.id,
              registrationStatus:
                confirmed.registration.status,
              paymentStatus:
                confirmed.registration.paymentStatus,
              alreadyConfirmed:
                confirmed.alreadyConfirmed,
            };
          },
          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
      );

    /*
     * Throw outside the transaction so terminal
     * capacity cancellation is not rolled back.
     */
    if (result.kind === 'CAPACITY_CONFLICT') {
      eventPaymentConflict(
        'EVENT_FULL',
        'No seats remain. Do not collect this cash payment.',
      );
    }

    if (result.kind === 'ORGANIZER_CONFLICT') {
      eventPaymentConflict(
        'ORGANIZER_PAYMENT_FORBIDDEN',
        'Organizer participation does not require payment.',
      );
    }

    const { kind: _kind, ...response } = result;

    return response;
  }

  /**
   * Returns payment history only to the owner.
   * Previous generations remain visible.
   */
  async getPaymentHistory(
    accountId: string,
    registrationId: string,
  ) {

    const ownedRegistration =
  await this.prisma.eventRegistration.findFirst({
    where: {
      id: registrationId,

      accountId,
    },

    select: {
      id: true,

      status: true,

      participationType: true,

      account: {
        select: {
          role: true,
          status: true,
          universityStudentId: true,
        },
      },
    },
  });

if (
  ownedRegistration &&
  ownedRegistration.account.role === 'STUDENT' &&
  ownedRegistration.account.status === 'ACTIVE' &&
  ownedRegistration.account.universityStudentId &&
  ownedRegistration.participationType === 'ATTENDEE' &&
  ownedRegistration.status === 'PENDING_PAYMENT'
) {
  await this.expiration.expireRegistration(
    registrationId,
  );
}
    return this.prisma.$transaction(
      async tx => {
        await this.assertActiveStudent(
          tx,
          accountId,
        );

        const registration =
          await tx.eventRegistration.findFirst({
            where: {
              id: registrationId,
              accountId,
            },
          });

        if (!registration) {
          throw new NotFoundException(
            'Event registration not found.',
          );
        }

        const payments =
          await tx.payment.findMany({
            where: {
              eventRegistrationId:
                registration.id,
            },
            include: {
              attempts: {
                select: {
                    id: true,
                    status: true,
                    initiatedAt: true,
                    nominalDeadlineAt: true,
                    processingGraceEndsAt: true,
                    eventInvalidatedAt: true,
                    eventInvalidationReason: true,
                    resolvedAt: true,
                    createdAt: true,
                },
                orderBy: [
                    {
                    createdAt: 'asc',
                    },
                    {
                    id: 'asc',
                    },
                ],
                },
              eventRefund: {
                select: {
                  id: true,
                  status: true,
                  amount: true,
                  reason: true,
                  requestedAt: true,
                  completedAt: true,
                },
              },
            },
            orderBy: [
              {
                createdAt: 'asc',
              },
              {
                id: 'asc',
              },
            ],
          });




        return {
          registrationId: registration.id,
          generation: registration.generation,
          registrationStatus: registration.status,
          paymentStatus:
            registration.paymentStatus,
          payments: payments.map(payment => ({
            ...this.serializePayment(payment),
           attempts: payment.attempts.map(attempt => ({
            id: attempt.id,
            status: attempt.status,
            initiatedAt: attempt.initiatedAt,
            nominalDeadlineAt: attempt.nominalDeadlineAt,
            graceEndsAt: attempt.processingGraceEndsAt,
            eventInvalidatedAt: attempt.eventInvalidatedAt,
            eventInvalidationReason: attempt.eventInvalidationReason,
            resolvedAt: attempt.resolvedAt,
            createdAt: attempt.createdAt,
            })),
            refund: payment.eventRefund
              ? {
                  ...payment.eventRefund,
                  amount:
                    payment.eventRefund.amount
                      .toFixed(2),
                }
              : null,
          })),
        };
      },
    );
  }


  async getPendingCashPayments(
  administratorAccountId: string,
  eventId: string,
) {
  return this.prisma.$transaction(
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

      await this.adminAssignments.assertCanManageClub(
  event.clubId,
  administratorAccountId,
  tx,
);

            await this.organizerParticipation
            .synchronizeOrganizers(
                tx,
                eventId,
            );

            await this.assertPrimaryAdministrator(
            tx,
            event.clubId,
            administratorAccountId,
            );

      const capacity =
        await getEventCapacity(
          tx,
          eventId,
          event.capacity,
        );

      const now =
        await getEventTransactionTime(tx);

      const payments =
        await tx.payment.findMany({
          where: {
            method: 'IN_PERSON',
            provider: 'MANUAL',
            status: 'AWAITING_CASH',
            membershipApplicationId: null,
            eventRegistration: {
              is: {
                eventId,
                participationType: 'ATTENDEE',
                status: 'PENDING_PAYMENT',
              },
            },
          },
          include: {
            eventRegistration: {
              include: {
                account: {
                  select: {
                    id: true,
                    role: true,
                    status: true,
                    universityStudent: {
                      select: {
                        fullName: true,
                        universityId: true,
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: [
            {
              createdAt: 'asc',
            },
            {
              id: 'asc',
            },
          ],
        });

        const registrationIds = [
  ...new Set(
    payments
      .map(payment => payment.eventRegistrationId)
      .filter((id): id is string => id !== null),
  ),
];

const unresolvedRefunds =
  await tx.eventRefund.findMany({
    where: {
      registrationId: {
        in: registrationIds,
      },

      status: {
        in: [
          'REQUIRED',
          'PROCESSING',
          'FAILED',
        ],
      },
    },

    select: {
      registrationId: true,
    },
  });

const registrationsWithUnresolvedRefunds =
  new Set(
    unresolvedRefunds.map(
      refund => refund.registrationId,
    ),
  );








const rows = payments
        .filter(payment =>
          payment.eventRegistration !== null &&
          payment.eventRegistrationGeneration ===
            payment.eventRegistration.generation,
        )
        .map(payment => {
          const registration =
            payment.eventRegistration!;

          let collectable = true;

let blockingReason: string | null = null;

if (
  registration.accountId ===
  administratorAccountId
) {
  collectable = false;
  blockingReason =
    'SELF_CONFIRMATION_FORBIDDEN';

} else if (
  registration.account.status !== 'ACTIVE' ||
  registration.account.role !== 'STUDENT' ||
  !registration.account.universityStudent
) {
  collectable = false;
  blockingReason =
    'STUDENT_ACCOUNT_REQUIRED';

} else if (
  registrationsWithUnresolvedRefunds.has(
    registration.id,
  )
) {
  collectable = false;
  blockingReason =
    'PREVIOUS_REFUND_UNRESOLVED';

} else {
            try {
              assertEventPaymentMatchesQuote(
                registration,
                payment,
              );

              assertEventPaymentInitiationAllowed(
                event,
                registration,
                now,
                capacity.isFull,
              );
            } catch (error) {
              if (
                error instanceof ConflictException
              ) {
                collectable = false;

                const response =
                  error.getResponse();

                blockingReason =
                  typeof response === 'object' &&
                  'code' in response
                    ? String(response.code)
                    : 'PAYMENT_NOT_CONFIRMABLE';
              } else {
                throw error;
              }
            }
          }

          return {
            paymentId: payment.id,
            registrationId: registration.id,
            generation: registration.generation,
            student:
              registration.account.universityStudent,
            amount: payment.amount.toFixed(2),
            currency: payment.currency,
            status: payment.status,
            paymentDeadlineAt:
              registration.paymentDeadlineAt,
            selectedAt: payment.createdAt,
            collectable,
            blockingReason,
          };
        });

      return {
        eventId,
        capacity: capacity.capacity,
        confirmedAttendeeCount:
          capacity.confirmedAttendeeCount,
        remainingSeats:
          capacity.remainingSeats,
        total: rows.length,
        payments: rows,
      };
    },
  );
}

}