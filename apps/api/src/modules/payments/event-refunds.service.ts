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
} from '../../shared/events/event-payment-rules';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  EventRegistrationLifecycleService,
} from '../events/event-registration-lifecycle.service';

import {
  EventOrganizerParticipationService,
} from '../events/event-organizer-participation.service';

import { EventWithdrawalExpirationService } from './event-withdrawal-expiration.service';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';


@Injectable()
export class EventRefundsService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly adminAssignments:
      ClubAdminAssignmentsService,

    private readonly lifecycle:
      EventRegistrationLifecycleService,

    private readonly organizers:
      EventOrganizerParticipationService,

    private readonly withdrawalExpiration: EventWithdrawalExpirationService =
      new EventWithdrawalExpirationService(prisma),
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

  private matchesRefundPaymentEvidence(
  refund: {
    registrationId: string;
    generation: number;
    amount: Prisma.Decimal;
    currency: string;
  },

  payment: {
    membershipApplicationId: string | null;
    eventRegistrationId: string | null;
    eventRegistrationGeneration: number | null;
    amount: Prisma.Decimal;
    currency: string;
  },
): boolean {
  return (
    payment.membershipApplicationId === null &&

    payment.eventRegistrationId ===
      refund.registrationId &&

    payment.eventRegistrationGeneration ===
      refund.generation &&

    refund.amount.eq(payment.amount) &&

    refund.currency === payment.currency &&

    refund.amount.gt(0)
  );
}

  async confirmCashRefund(
    eventId: string,
    refundId: string,
    administratorAccountId: string,
  ) {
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

          await this.adminAssignments.assertCanManageClub(
            event.clubId,
            administratorAccountId,
            tx,
          );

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

                payment: true,

                withdrawalRequest: true,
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
            registration.accountId ===
            administratorAccountId
          ) {
            throw new ForbiddenException({
              code: 'SELF_CONFIRMATION_FORBIDDEN',

              message:
                'Administrators cannot confirm their own refunds.',
            });
          }

          await this.assertPrimaryAdministrator(
            tx,
            event.clubId,
            administratorAccountId,
          );

          if (
            refund.method !== 'IN_PERSON' ||

            payment.method !== 'IN_PERSON' ||

            payment.provider !== 'MANUAL'
          ) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'This is not a cash refund.',
            );
          }

          if (
  !this.matchesRefundPaymentEvidence(
    refund,
    payment,
  )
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

              refundStatus: refund.status,

              registrationId: registration.id,

              registrationStatus:
                registration.status,

              completedAt:
                refund.completedAt,

              completedById:
                refund.completedById,

              alreadyCompleted: true,
            };
          }

          if (
            refund.status !== 'REQUIRED' ||

            (
              payment.status !== 'CONFIRMED' &&

              payment.status !== 'REFUND_REQUIRED'
            ) ||

            !payment.confirmedAt
          ) {
            return eventPaymentConflict(
              'REFUND_NOT_DUE',
              'This refund is not awaiting cash repayment.',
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


          const voluntary =
            refund.reason === 'VOLUNTARY';

            const materialChange =
            refund.reason === 'MATERIAL_CHANGE';

            const attendanceWithdrawal =
            voluntary || materialChange;

          if (voluntary) {
            if (
              !withdrawal ||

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

              event.legacyHistorical ||

              !event.startsAt ||

              !event.registrationDeadlineAt ||

              !registration.paymentDeadlineAt ||

              now >= withdrawal.deadlineAt ||

              now >= event.startsAt ||

              now >= event.registrationDeadlineAt ||

              now >= registration.paymentDeadlineAt
            ) {
              return eventPaymentConflict(
                'REFUND_NOT_DUE',
                'The voluntary cash refund is no longer payable.',
              );
            }
         } else if (materialChange) {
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
      withdrawal.deadlineAt
  ) {
    return eventPaymentConflict(
      'REFUND_NOT_DUE',

      'Valid material-change withdrawal evidence is required.',
    );
  }

  const appliedRevision =
    await tx.eventRevision.findFirst({
      where: {
        id:
          withdrawal.revisionId,

        eventId:
          event.id,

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

      'The exceptional refund does not reference an applicable approved material revision.',
    );
  }
} else if (
  refund.reason !== 'ORGANIZER_CONVERSION' &&
  refund.reason !== 'EVENT_CANCELLED' &&
  refund.reason !== 'CAPACITY' &&
  refund.reason !== 'LATE_CAPTURE'
) {
  return eventPaymentConflict(
    'REFUND_NOT_DUE',

    'This refund requires a different settlement workflow.',
  );
}

          const completed =
            await tx.eventRefund.update({
              where: {
                id: refund.id,
              },

              data: {
                status: 'COMPLETED',

                completedAt: now,

                completedById:
                  administratorAccountId,

                lastErrorSafe: null,
              },
            });

            await notifyEventFinancialTransition(
  tx,

  {
    kind:
      'CASH_REFUND_COMPLETED',

    registrationId:
      refund.registrationId,

    refundId:
      completed.id,

    transitionId:
      completed.id,

    occurredAt:
      now,
  },
);


          await tx.payment.update({
            where: {
              id: payment.id,
            },

            data: {
              status: 'REFUNDED',
            },
          });

         let finalRegistration =
            registration;

            if (attendanceWithdrawal) {
            const endReason =
            materialChange
            ? 'MATERIAL_CHANGE_WITHDRAWAL'
            : 'VOLUNTARY_WITHDRAWAL';
                    finalRegistration =
              await tx.eventRegistration.update({
                where: {
                  id: registration.id,
                },

                data: {
                  status: 'CANCELLED',

                  paymentStatus: 'REFUNDED',

                  cancelledAt: now,

                  endReason,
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
                registration: finalRegistration,

                kind: 'CANCELLED',

                revision: event.revision,

                occurredAt: now,

                actorId:
                  administratorAccountId,

                reason: endReason,
              },
            );
          } else if (
            registration.generation ===
              refund.generation &&

            registration.participationType ===
              'ATTENDEE' &&

            (
              registration.status === 'CANCELLED' ||

              registration.status === 'EXPIRED'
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
              finalRegistration = await tx.eventRegistration.update({
                where: {
                  id: registration.id,
                },

                data: {
                  paymentStatus: 'REFUNDED',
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
                status: 'COMPLETED',
                completedAt: now,
              },
            });
          }

          return {
            refundId: completed.id,

            refundStatus: completed.status,

            registrationId:
              finalRegistration.id,

            registrationStatus:
              finalRegistration.status,

            paymentStatus:
              finalRegistration.paymentStatus,

            completedAt:
              completed.completedAt,

            completedById:
              completed.completedById,

            alreadyCompleted: false,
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
  async listRefunds(
    eventId: string,
    administratorAccountId: string,

    query: {
      status?: Prisma.EventRefundWhereInput['status'];
      method?: Prisma.EventRefundWhereInput['method'];
      page: number;
      limit: number;
    },
  ) {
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

          await this.assertPrimaryAdministrator(
            tx,
            event.clubId,
            administratorAccountId,
          );

          await this.withdrawalExpiration.expireUnderEventLock(tx, eventId);

          const now =
            await getEventTransactionTime(tx);

          const where: Prisma.EventRefundWhereInput = {
            registration: {
              eventId,
            },

            ...(query.status
              ? { status: query.status }
              : {}),

            ...(query.method
              ? { method: query.method }
              : {}),
          };

          const total =
            await tx.eventRefund.count({
              where,
            });

          const refunds =
            await tx.eventRefund.findMany({
              where,

              skip:
                (query.page - 1) * query.limit,

              take: query.limit,

              orderBy: [
                { requestedAt: 'desc' },
                { id: 'asc' },
              ],

              include: {
                registration: {
                  include: {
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

              withdrawalRequest: {
                select: {
                    id: true,

                    status: true,

                    deadlineAt: true,

                    kind: true,

                    revisionId: true,

                    registrationId: true,

                    generation: true,

                    decidedAt: true,

                    decidedById: true,

                    requestedById: true,

                    requestedAt: true,
                },
                },

                            payment: {
                select: {
                    id: true,
                    status: true,
                    method: true,
                    provider: true,
                    confirmedAt: true,

                    membershipApplicationId: true,
                    eventRegistrationId: true,
                    eventRegistrationGeneration: true,
                    amount: true,
                    currency: true,
                },
                },
              },
            });

          return {
            eventId,

            total,

            page: query.page,

            limit: query.limit,

            refunds: refunds.map(refund => {
              const registration =
                refund.registration;

              const withdrawal =
                refund.withdrawalRequest;

             let canConfirmCash =
  refund.method === 'IN_PERSON' &&

  refund.status === 'REQUIRED' &&

  refund.payment.method === 'IN_PERSON' &&

  refund.payment.provider === 'MANUAL' &&

  refund.payment.confirmedAt !== null &&

  (
    refund.payment.status === 'CONFIRMED' ||

    refund.payment.status === 'REFUND_REQUIRED'
  ) &&

  registration.accountId !==
    administratorAccountId &&

  this.matchesRefundPaymentEvidence(
    refund,
    refund.payment,
  );
              if (refund.reason === 'VOLUNTARY') {
                canConfirmCash =
                  canConfirmCash &&
                  withdrawal !== null &&
                  withdrawal.status === 'APPROVED' &&
                  withdrawal.deadlineAt > now &&
                  registration.generation ===
                    refund.generation &&
                  registration.participationType ===
                    'ATTENDEE' &&
                  registration.status === 'CONFIRMED' &&
                  registration.paymentStatus === 'PAID' &&
                  registration.paymentDeadlineAt !== null &&
                  registration.paymentDeadlineAt > now &&
                  event.status === 'PUBLISHED' &&
                  !event.cancelledAt &&
                  !event.legacyHistorical &&
                  event.startsAt !== null &&
                  event.startsAt > now &&
                  event.registrationDeadlineAt !== null &&
                  event.registrationDeadlineAt > now;
              }
              else if (
            refund.reason === 'MATERIAL_CHANGE'
            ) {
            canConfirmCash =
                canConfirmCash &&

                withdrawal !== null &&

                withdrawal.kind === 'MATERIAL_CHANGE' &&

                withdrawal.status === 'APPROVED' &&

                withdrawal.revisionId !== null &&

                withdrawal.registrationId ===
                registration.id &&

                withdrawal.generation ===
                refund.generation &&

                registration.generation ===
                refund.generation &&

                registration.participationType ===
                'ATTENDEE' &&

                registration.status === 'CONFIRMED' &&

                registration.paymentStatus === 'PAID' &&

                withdrawal.decidedAt !== null &&

                withdrawal.decidedById ===
                withdrawal.requestedById &&

                withdrawal.requestedById ===
                registration.accountId &&

                withdrawal.requestedAt <
                withdrawal.deadlineAt &&

                event.status === 'PUBLISHED' &&

                !event.cancelledAt &&

                !event.legacyHistorical
             }else {
                canConfirmCash =
                  canConfirmCash &&
                  (
                    refund.reason === 'ORGANIZER_CONVERSION' ||
                    refund.reason === 'EVENT_CANCELLED' ||
                    refund.reason === 'CAPACITY' ||
                    refund.reason === 'LATE_CAPTURE'
                  );
              }

              return {
                id: refund.id,

                paymentId: refund.paymentId,

                registrationId:
                  refund.registrationId,

                generation: refund.generation,

                withdrawalRequestId:
                  refund.withdrawalRequestId,

                student:
                  registration.account.universityStudent,

                reason: refund.reason,

                amount:
                  refund.amount.toFixed(2),

                currency: refund.currency,

                method: refund.method,

                status: refund.status,

                requestedAt: refund.requestedAt,

                completedAt: refund.completedAt,

                completedById:
                  refund.completedById,

                registrationStatus:
                  registration.status,

                withdrawalStatus:
                  withdrawal?.status ?? null,

                deadlineAt:
                  withdrawal?.deadlineAt ?? null,

                canConfirmCash,
              };
            }),
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      ),
    );
  }
}