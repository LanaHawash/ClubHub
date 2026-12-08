import {
  Injectable,
  ForbiddenException,
  NotFoundException,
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
  assertEventPaymentMatchesQuote,
} from '../../shared/events/event-payment-rules';

import {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';

import {
  EventRegistrationLifecycleService,
} from './event-registration-lifecycle.service';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  EventOnlineRefundsService,
} from '../payments/event-online-refunds.service';

import { EventWithdrawalExpirationService } from '../payments/event-withdrawal-expiration.service';

@Injectable()
export class EventWithdrawalsService {
constructor(
  private readonly prisma: PrismaService,

  private readonly organizers:
    EventOrganizerParticipationService,

  private readonly lifecycle:
    EventRegistrationLifecycleService,

  private readonly adminAssignments:
    ClubAdminAssignmentsService,

  private readonly onlineRefunds:
    EventOnlineRefundsService,

  private readonly withdrawalExpiration: EventWithdrawalExpirationService =
    new EventWithdrawalExpirationService(prisma),
) {}
  private async assertActiveStudent(
    tx: Prisma.TransactionClient,
    accountId: string,
  ) {
    const account =
      await tx.account.findUnique({
        where: { id: accountId },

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

  private async loadOwnedRegistration(
    tx: Prisma.TransactionClient,
    registrationId: string,
    accountId: string,
  ) {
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

    await this.organizers.synchronizeOrganizers(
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

    return tx.eventRegistration.findFirstOrThrow({
      where: {
        id: registrationId,
        accountId,
      },

      include: {
        event: true,
      },
    });
  }

  private getOrdinaryDeadline(
    registration: Prisma.EventRegistrationGetPayload<{
      include: { event: true };
    }>,

    now: Date,
  ): Date {
    const event = registration.event;

    if (
      event.status !== 'PUBLISHED' ||
      event.cancelledAt ||
      event.legacyHistorical ||
      !event.registrationOpen ||
      !event.startsAt ||
      !event.registrationDeadlineAt ||
      !registration.paymentDeadlineAt
    ) {
      return eventPaymentConflict(
        'WITHDRAWAL_NOT_ALLOWED',
        'This registration is not eligible for ordinary withdrawal.',
      );
    }

    const deadline = new Date(
      Math.min(
        event.startsAt.getTime(),
        event.registrationDeadlineAt.getTime(),
        registration.paymentDeadlineAt.getTime(),
      ),
    );

    if (now >= deadline) {
      return eventPaymentConflict(
        'REGISTRATION_DEADLINE_PASSED',
        'The withdrawal deadline has passed.',
      );
    }

    return deadline;
  }

  private async assertNoUnresolvedAttempt(
    tx: Prisma.TransactionClient,
    registrationId: string,
    generation: number,
  ) {
    const attempt =
      await tx.paymentAttempt.findFirst({
        where: {
          payment: {
            eventRegistrationId:
              registrationId,

            eventRegistrationGeneration:
              generation,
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

    if (attempt) {
      eventPaymentConflict(
        'PAYMENT_ALREADY_PROCESSING',
        'The online payment must be resolved first.',
      );
    }
  }

  async cancelRegistration(
    registrationId: string,
    accountId: string,
  ) {
    const result =
      await withEventTransactionRetry(
        () => this.prisma.$transaction(
          async tx => {
            const registration =
              await this.loadOwnedRegistration(
                tx,
                registrationId,
                accountId,
              );

            if (
              registration.participationType ===
              'ORGANIZER'
            ) {
              return {
                kind: 'ORGANIZER_CONFLICT' as const,
              };
            }

            if (
              registration.status === 'CANCELLED' &&
              registration.endReason ===
                'STUDENT_CANCELLED'
            ) {
              return {
                kind: 'SUCCESS' as const,
                id: registration.id,
                generation: registration.generation,
                status: registration.status,
                paymentStatus:
                  registration.paymentStatus,
                endReason: registration.endReason,
                cancelledAt: registration.cancelledAt,
              };
            }

            const freeConfirmed =
              registration.status === 'CONFIRMED' &&
              registration.amountDue.isZero() &&
              registration.paymentStatus ===
                'NOT_REQUIRED';

            const pendingUnpaid =
              registration.status ===
                'PENDING_PAYMENT' &&
              (
                registration.paymentStatus ===
                  'PENDING' ||
                registration.paymentStatus ===
                  'FAILED'
              );

            if (
              !freeConfirmed &&
              !pendingUnpaid
            ) {
              eventPaymentConflict(
                'WITHDRAWAL_NOT_ALLOWED',
                'Paid registrations require a withdrawal request.',
              );
            }

            await this.assertNoUnresolvedAttempt(
              tx,
              registration.id,
              registration.generation,
            );

            const capturedPayment =
              await tx.payment.findFirst({
                where: {
                  eventRegistrationId:
                    registration.id,

                  eventRegistrationGeneration:
                    registration.generation,

                  status: {
                    in: [
                      'PROCESSING',
                      'CONFIRMED',
                      'REFUND_REQUIRED',
                    ],
                  },
                },

                select: {
                  id: true,
                },
              });

            if (capturedPayment) {
              eventPaymentConflict(
                'PAYMENT_ALREADY_PROCESSING',
                'An existing payment must be resolved first.',
              );
            }

            const outstandingRefund =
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

            if (outstandingRefund) {
              eventPaymentConflict(
                'PREVIOUS_REFUND_UNRESOLVED',
                'An existing refund must be resolved first.',
              );
            }

            const now =
              await getEventTransactionTime(tx);

            this.getOrdinaryDeadline(
              registration,
              now,
            );

            await tx.payment.updateMany({
              where: {
                eventRegistrationId:
                  registration.id,

                eventRegistrationGeneration:
                  registration.generation,

                status: 'AWAITING_CASH',
              },

              data: {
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

                  paymentStatus:
                    freeConfirmed
                      ? 'NOT_REQUIRED'
                      : 'FAILED',

                  cancelledAt: now,

                  endReason:
                    'STUDENT_CANCELLED',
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

                revision:
                  registration.event.revision,

                occurredAt: now,

                actorId: accountId,

                reason: 'STUDENT_CANCELLED',
              },
            );

            return {
              kind: 'SUCCESS' as const,
              id: cancelled.id,
              generation: cancelled.generation,
              status: cancelled.status,
              paymentStatus: cancelled.paymentStatus,
              endReason: cancelled.endReason,
              cancelledAt: cancelled.cancelledAt,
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
      return eventPaymentConflict(
        'ORGANIZER_PARTICIPATION',
        'Organizers cannot cancel ordinary registration.',
      );
    }

    const { kind: _kind, ...response } = result;

    return response;
  }

  async requestWithdrawal(
    registrationId: string,
    accountId: string,
    reason?: string,
  ) {
    const result =
      await withEventTransactionRetry(
        () => this.prisma.$transaction(
          async tx => {
            const registration =
              await this.loadOwnedRegistration(
                tx,
                registrationId,
                accountId,
              );

            if (
              registration.participationType ===
              'ORGANIZER'
            ) {
              return {
                kind: 'ORGANIZER_CONFLICT' as const,
              };
            }

            if (
              registration.status !== 'CONFIRMED' ||
              registration.paymentStatus !== 'PAID' ||
              !registration.amountDue.gt(0)
            ) {
              eventPaymentConflict(
                'WITHDRAWAL_NOT_ALLOWED',
                'Only confirmed paid attendees may request withdrawal.',
              );
            }

            const existing =
              await tx.eventWithdrawalRequest.findFirst({
                where: {
                  registrationId:
                    registration.id,

                  generation:
                    registration.generation,

                  status: {
                    in: [
                      'REQUESTED',
                      'APPROVED',
                    ],
                  },
                },
              });

            if (existing) {
              return {
                kind: 'SUCCESS' as const,
                withdrawal: existing,
              };
            }

            const payment =
              await tx.payment.findFirst({
                where: {
                  eventRegistrationId:
                    registration.id,

                  eventRegistrationGeneration:
                    registration.generation,

                  status: 'CONFIRMED',
                },
              });

            if (!payment) {
              return eventPaymentConflict(
                'WITHDRAWAL_NOT_ALLOWED',
                'No confirmed payment exists for this registration.',
              );
            }

            assertEventPaymentMatchesQuote(
              registration,
              payment,
            );

            await this.assertNoUnresolvedAttempt(
              tx,
              registration.id,
              registration.generation,
            );

            const outstandingRefund =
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

            if (outstandingRefund) {
              eventPaymentConflict(
                'PREVIOUS_REFUND_UNRESOLVED',
                'An existing refund must be resolved first.',
              );
            }

            const now =
              await getEventTransactionTime(tx);

            const deadline =
              this.getOrdinaryDeadline(
                registration,
                now,
              );

            const withdrawal =
              await tx.eventWithdrawalRequest.create({
                data: {
                  registrationId:
                    registration.id,

                  generation:
                    registration.generation,

                  requestedById:
                    accountId,

                  kind: 'VOLUNTARY',

                  status: 'REQUESTED',

                  reason:
                    reason?.trim() || null,

                  requestedAt: now,

                  deadlineAt: deadline,
                },
              });

            return {
              kind: 'SUCCESS' as const,
              withdrawal,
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
      return eventPaymentConflict(
        'ORGANIZER_PARTICIPATION',
        'Organizers cannot request ordinary withdrawal.',
      );
    }

    return result.withdrawal;
  }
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

    const currentAssignment =
      await tx.clubAdminAssignment.findUniqueOrThrow({
        where: {
          id: assignment.id,
        },
      });

    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "BoardAppointment"
      WHERE "id" =
        ${currentAssignment.boardAppointmentId}::uuid
      FOR UPDATE
    `;

    await this.adminAssignments.assertCanManageClub(
      clubId,
      accountId,
      tx,
    );
  }

  async listWithdrawals(
    eventId: string,
    administratorAccountId: string,

    query: {
      status?: Prisma.EventWithdrawalRequestWhereInput['status'];
      page: number;
      limit: number;
    },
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

        await this.assertPrimaryAdministrator(
          tx,
          event.clubId,
          administratorAccountId,
        );

        await this.withdrawalExpiration.expireUnderEventLock(tx, eventId);

        const where:
          Prisma.EventWithdrawalRequestWhereInput = {
            registration: {
              eventId,
            },

            ...(query.status
              ? {
                  status: query.status,
                }
              : {}),
          };

        const total =
          await tx.eventWithdrawalRequest.count({
            where,
          });

        const withdrawals =
          await tx.eventWithdrawalRequest.findMany({
            where,

            skip:
              (query.page - 1) * query.limit,

            take: query.limit,

            orderBy: [
              {
                requestedAt: 'desc',
              },

              {
                id: 'asc',
              },
            ],

            include: {
              registration: {
                select: {
                  id: true,
                  generation: true,
                  status: true,
                  paymentStatus: true,
                  amountDue: true,
                  currency: true,

                  account: {
                    select: {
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

              refunds: {
                select: {
                  id: true,
                  status: true,
                  amount: true,
                  currency: true,
                  method: true,
                  completedAt: true,
                },
              },
            },
          });

        return {
          eventId,
          total,

          page: query.page,
          limit: query.limit,

          withdrawals:
            withdrawals.map(withdrawal => ({
              ...withdrawal,

              registration: {
                ...withdrawal.registration,

                amountDue:
                  withdrawal.registration
                    .amountDue.toFixed(2),
              },

              refunds:
                withdrawal.refunds.map(refund => ({
                  ...refund,

                  amount:
                    refund.amount.toFixed(2),
                })),
            })),
        };
      },
    );
  }

  async decideWithdrawal(
    eventId: string,
    requestId: string,
    administratorAccountId: string,
    decision: 'APPROVE' | 'DECLINE',
    note?: string,
  ) {
await withEventTransactionRetry(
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

      await this.assertPrimaryAdministrator(
        tx,
        event.clubId,
        administratorAccountId,
      );

      await this.withdrawalExpiration.expireUnderEventLock(
        tx,
        eventId,
      );
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.ReadCommitted,
    },
  ),
);
    const result = await withEventTransactionRetry(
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

          await this.adminAssignments.assertCanManageClub(
            event.clubId,
            administratorAccountId,
            tx,
          );

          await this.organizers.synchronizeOrganizers(
            tx,
            eventId,
          );

          const withdrawal =
            await tx.eventWithdrawalRequest.findFirst({
              where: {
                id: requestId,

                registration: {
                  eventId,
                },
              },

              include: {
                registration: {
                  include: {
                    event: true,
                  },
                },
              },
            });

          if (!withdrawal) {
            throw new NotFoundException(
              'Withdrawal request not found.',
            );
          }

          const registration =
            withdrawal.registration;

          if (
            registration.accountId ===
            administratorAccountId
          ) {
            throw new ForbiddenException({
              code: 'SELF_CONFIRMATION_FORBIDDEN',

              message:
                'Administrators cannot decide their own withdrawal requests.',
            });
          }

          await this.assertPrimaryAdministrator(
            tx,
            event.clubId,
            administratorAccountId,
          );

          if (
            withdrawal.generation !==
              registration.generation ||

            registration.participationType !==
              'ATTENDEE'
          ) {
            return eventPaymentConflict(
              'WITHDRAWAL_NOT_ALLOWED',
              'This withdrawal is no longer applicable.',
            );
          }

          const requestedStatus =
            decision === 'APPROVE'
              ? 'APPROVED'
              : 'DECLINED';

          if (
            withdrawal.status === requestedStatus
          ) {
            const refunds =
              await tx.eventRefund.findMany({
                where: {
                  withdrawalRequestId:
                    withdrawal.id,
                },
              });

            return {
              withdrawal,

              refunds:
                refunds.map(refund => ({
                  ...refund,

                  amount:
                    refund.amount.toFixed(2),
                })),

              alreadyDecided: true,
            };
          }

          if (
            withdrawal.status !== 'REQUESTED' ||

            registration.status !== 'CONFIRMED' ||

            registration.paymentStatus !== 'PAID'
          ) {
            return eventPaymentConflict(
              'WITHDRAWAL_NOT_ALLOWED',
              'The withdrawal request cannot be decided.',
            );
          }

          const now =
            await getEventTransactionTime(tx);

          this.getOrdinaryDeadline(
            registration,
            now,
          );

          if (
            withdrawal.kind !== 'VOLUNTARY' ||

            now >= withdrawal.deadlineAt
          ) {
            return eventPaymentConflict(
              'WITHDRAWAL_NOT_ALLOWED',
              'The withdrawal request is no longer eligible for a decision.',
            );
          }

          if (decision === 'DECLINE') {
            const declined =
              await tx.eventWithdrawalRequest.update({
                where: {
                  id: withdrawal.id,
                },

                data: {
                  status: 'DECLINED',

                  decidedAt: now,

                  decidedById:
                    administratorAccountId,

                  decisionNote:
                    note?.trim() || null,
                },
              });

            return {
              withdrawal: declined,
              refunds: [],
              alreadyDecided: false,
            };
          }

          const payment =
            await tx.payment.findFirst({
              where: {
                eventRegistrationId:
                  registration.id,

                eventRegistrationGeneration:
                  registration.generation,

                status: 'CONFIRMED',
              },

              include: {
                eventRefund: true,
              },
            });

          if (!payment) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'No confirmed payment exists.',
            );
          }

          assertEventPaymentMatchesQuote(
            registration,
            payment,
          );

          if (payment.eventRefund) {
            return eventPaymentConflict(
              'PREVIOUS_REFUND_UNRESOLVED',
              'A refund record already exists for this payment.',
            );
          }

          const approved =
            await tx.eventWithdrawalRequest.update({
              where: {
                id: withdrawal.id,
              },

              data: {
                status: 'APPROVED',

                decidedAt: now,

                decidedById:
                  administratorAccountId,

                decisionNote:
                  note?.trim() || null,
              },
            });

          const refund =
            await tx.eventRefund.create({
              data: {
                paymentId: payment.id,

                registrationId:
                  registration.id,

                generation:
                  registration.generation,

                withdrawalRequestId:
                  approved.id,

                reason: 'VOLUNTARY',

                amount: payment.amount,

                currency: payment.currency,

                method: payment.method,

                status: 'REQUIRED',

                requestedAt: now,

                idempotencyKey:
                  `event-refund:${payment.id}`,
              },
            });

          return {
            withdrawal: approved,

            refunds: [
              {
                ...refund,

                amount:
                  refund.amount.toFixed(2),
              },
            ],

            alreadyDecided: false,
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
    );
    if (decision !== 'APPROVE') {
  return result;
}

const onlineRefund =
  result.refunds.find(
    refund =>
      refund.method === 'ONLINE' &&
      (
        refund.status === 'REQUIRED' ||
        refund.status === 'PROCESSING' ||
        refund.status === 'FAILED'
      ),
  );

if (!onlineRefund) {
  return result;
}

try {
  const initiation =
    await this.onlineRefunds.initiateOrRetryRefund(
      eventId,

      onlineRefund.id,

      administratorAccountId,
    );

  return {
    ...result,

    refunds: result.refunds.map(
      refund =>
        refund.id === onlineRefund.id
          ? {
              ...refund,

              status:
                initiation.status,
            }
          : refund,
    ),

    onlineRefundInitiation: {
      attempted: true,

      status:
        initiation.status,

      retryRequired: false,
    },
  };
} catch {
  /*
   * Approval and the persistent refund obligation
   * have already committed.
   *
   * An initiation failure must not erase that
   * obligation or release the attendee's seat.
   */
  const currentRefund =
    await this.prisma.eventRefund.findUniqueOrThrow({
      where: {
        id: onlineRefund.id,
      },

      select: {
        status: true,
      },
    });

  return {
    ...result,

    refunds: result.refunds.map(
      refund =>
        refund.id === onlineRefund.id
          ? {
              ...refund,

              status:
                currentRefund.status,
            }
          : refund,
    ),

    onlineRefundInitiation: {
      attempted: true,

      status:
        currentRefund.status,

      retryRequired:
        currentRefund.status === 'REQUIRED' ||
        currentRefund.status === 'FAILED',
    },
  };
}
}
}