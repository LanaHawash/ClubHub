import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  EventRegistration,
  Prisma,
} from '../../generated/prisma/client';


import {
  EventRegistrationQueryDto,
} from './dto/event-registration-query.dto';

import {
  upcomingEventWhere,
  pastEventWhere,
} from './event-public-state';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  getEventTransactionTime,
  lockEventWithClubs,
  lockEvents,
} from '../../shared/events/event-lock';

import {
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  evaluateRegistrationAvailability,
} from '../../shared/events/event-registration-state';

import {
  EventEligibilityService,
} from './event-eligibility.service';

import {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';

import {
  EventRegistrationLifecycleService,
} from './event-registration-lifecycle.service';

import {
  EventPaymentExpirationService,
} from '../payments/event-payment-expiration.service';

import {
  resolveEventInvitationKind,
} from '../../shared/events/event-invitation-eligibility';

import { EventWithdrawalExpirationService } from '../payments/event-withdrawal-expiration.service';

import {
  notifyPendingCapacityReached,
} from '../../shared/events/event-capacity-notifications';


@Injectable()
export class EventRegistrationsService {
  constructor(
  private readonly prisma: PrismaService,

  private readonly eligibility:
    EventEligibilityService,

  private readonly organizerParticipation:
    EventOrganizerParticipationService,

  private readonly lifecycle:
    EventRegistrationLifecycleService,

  private readonly expiration:
    EventPaymentExpirationService =
      new EventPaymentExpirationService(
        prisma,
        lifecycle,
        organizerParticipation,
      ),
) {}

  private conflict(
    code: string,
    message: string,
  ): never {
    throw new ConflictException({
      code,
      message,
    });
  }

  private serialize(
    registration: EventRegistration,
  ) {
    return {
      id: registration.id,

      eventId: registration.eventId,

      generation: registration.generation,

      participationType:
        registration.participationType,

      status: registration.status,

      paymentStatus:
        registration.paymentStatus,

      tier: registration.quotedTier,

      amountDue:
        registration.amountDue.toFixed(2),

      currency: registration.currency,

      registeredRevision:
        registration.registeredRevision,

      registeredAt:
        registration.registeredAt.toISOString(),

      confirmedAt:
        registration.confirmedAt?.toISOString() ??
        null,

      cancelledAt:
        registration.cancelledAt?.toISOString() ??
        null,

      paymentDeadlineAt:
        registration.paymentDeadlineAt?.toISOString() ??
        null,

      endReason:
        registration.endReason,
    };
  }

  private async buildOwnRegistrationView(
  tx: Prisma.TransactionClient,

  registration: EventRegistration,

  now: Date,
) {
  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: registration.eventId,
      },

      select: {
        id: true,

        title: true,

        status: true,

        revision: true,

        capacity: true,

        startsAt: true,

        endsAt: true,

        deliveryMode: true,

        imageUrl: true,

        legacyHistorical: true,

        issuesCertificate: true,

        registrationOpen: true,

        registrationDeadlineAt: true,

        registrationFrozenAt: true,

        cancelledAt: true,

        club: {
          select: {
            id: true,

            name: true,

            logoUrl: true,
          },
        },
      },
    });

  const capacity =
    await getEventCapacity(
      tx,

      event.id,

      event.capacity,
    );

  const availability =
    evaluateRegistrationAvailability(
      event,

      now,

      capacity.isFull,
    );

  const beforeCutoff =
    event.status === 'PUBLISHED' &&

    !event.cancelledAt &&

    !event.legacyHistorical &&

    event.registrationOpen &&

    event.startsAt !== null &&

    event.startsAt > now &&

    event.registrationDeadlineAt !== null &&

    event.registrationDeadlineAt > now &&

    (
      registration.paymentDeadlineAt === null ||

      registration.paymentDeadlineAt > now
    );

  const isAttendee =
    registration.participationType ===
      'ATTENDEE';

  const isPending =
    registration.status ===
      'PENDING_PAYMENT';

  const isConfirmed =
    registration.status ===
      'CONFIRMED';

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

  await new EventWithdrawalExpirationService(this.prisma).expireUnderEventLock(tx, event.id);

  const withdrawal =
    await tx.eventWithdrawalRequest.findFirst({
      where: {
        registrationId:
          registration.id,

        generation:
          registration.generation,
      },

      orderBy: [
        {
          requestedAt: 'desc',
        },

        {
          id: 'desc',
        },
      ],

      select: {
        id: true,

        kind: true,

        status: true,

        requestedAt: true,

        deadlineAt: true,

        completedAt: true,
      },
    });

  const activeWithdrawal =
    withdrawal?.status === 'REQUESTED' ||

    withdrawal?.status === 'APPROVED';

  const unresolvedRefund = await tx.eventRefund.findFirst({
    where: {
      registrationId: registration.id,
      status: { in: ['REQUIRED', 'PROCESSING', 'FAILED'] },
    },
    select: { id: true },
  });

  const materialChangeWindowOpen =
  isAttendee &&

  isConfirmed &&

  event.status === 'PUBLISHED' &&

  !event.cancelledAt &&

  !event.legacyHistorical &&

  event.registrationOpen &&

  event.startsAt !== null &&

  event.startsAt > now &&

  registration.registeredRevision !== null &&

  registration.confirmedAt !== null;

const appliedMaterialRevision =
  materialChangeWindowOpen
    ? await tx.eventRevision.findFirst({
        where: {
          eventId:
            event.id,

          state:
            'APPLIED',

          proposedRevision:
            event.revision,

          resolvedAt: {
            not: null,

            lte: now,
          },
        },

        select: {
          id: true,

          proposedRevision: true,

          resolvedAt: true,
        },
      })
    : null;

const hasMaterialChangeEntitlement =
  appliedMaterialRevision !== null &&

  appliedMaterialRevision.resolvedAt !== null &&

  registration.registeredRevision !== null &&

  registration.registeredRevision <
    appliedMaterialRevision.proposedRevision &&

  registration.confirmedAt !== null &&

  registration.confirmedAt <=
    appliedMaterialRevision.resolvedAt;

const freeMaterialChangeEligible =
  registration.amountDue.isZero() &&

  registration.paymentStatus ===
    'NOT_REQUIRED' &&

  !activeWithdrawal &&

  !unresolvedRefund;

let paidMaterialChangeEligible = false;

if (
  hasMaterialChangeEntitlement &&

  registration.amountDue.gt(0) &&

  registration.paymentStatus === 'PAID'
) {
  const applicablePayments =
    await tx.payment.findMany({
      where: {
        eventRegistrationId:
          registration.id,

        eventRegistrationGeneration:
          registration.generation,

        status: {
          in: [
            'CONFIRMED',

            'REFUND_REQUIRED',
          ],
        },
      },

      include: {
        eventRefund: true,
      },

      take: 2,
    });

  if (
    applicablePayments.length === 1
  ) {
    const payment =
      applicablePayments[0];

    const refund =
      payment.eventRefund;

    const unrelatedRefund =
      await tx.eventRefund.findFirst({
        where: {
          registrationId:
            registration.id,

          paymentId: {
            not: payment.id,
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
          id: true,
        },
      });

    const activeExceptional =
      await tx.eventWithdrawalRequest.findFirst({
        where: {
          registrationId:
            registration.id,

          generation:
            registration.generation,

          kind:
            'MATERIAL_CHANGE',

          status: {
            in: [
              'APPROVED',

              'COMPLETED',
            ],
          },
        },

        select: {
          id: true,
        },
      });

    paidMaterialChangeEligible =
      payment.amount.eq(
        registration.amountDue,
      ) &&

      payment.currency ===
        registration.currency &&

      !unrelatedRefund &&

      !activeExceptional &&

      (
        !activeWithdrawal ||

        withdrawal?.kind === 'VOLUNTARY'
      ) &&

      (
        (
          refund === null &&

          payment.status === 'CONFIRMED'
        ) ||

        (
          refund !== null &&

          refund.reason === 'VOLUNTARY' &&

          refund.status !== 'COMPLETED' &&

          refund.registrationId ===
            registration.id &&

          refund.generation ===
            registration.generation &&

          refund.amount.eq(
            payment.amount,
          ) &&

          refund.currency ===
            payment.currency &&

          refund.method ===
            payment.method
        )
      );
  }
}

const canRequestMaterialChangeWithdrawal =
  materialChangeWindowOpen &&

  hasMaterialChangeEntitlement &&

  !unresolvedAttempt &&

  (
    freeMaterialChangeEligible ||

    paidMaterialChangeEligible
  );

 const invitationKind =
  resolveEventInvitationKind(
    event,

    registration,
  );

const invitation =
  invitationKind
    ? await tx.eventInvitation.findFirst({
        where: {
          eventId:
            event.id,

          registrationId:
            registration.id,

          generation:
            registration.generation,

          revision:
            event.revision,

          kind:
            invitationKind,

          revokedAt: null,
        },

        select: {
          id: true,
        },
      })
    : null;

  return {
    ...this.serialize(registration),

    event: {
      id: event.id,

      title: event.title,

      status: event.status,

      startsAt:
        event.startsAt?.toISOString() ??
        null,

      endsAt:
        event.endsAt?.toISOString() ??
        null,

      deliveryMode:
        event.deliveryMode,

      imageUrl:
        event.imageUrl,

      club:
        event.club,
    },

    withdrawalSummary:
      withdrawal
        ? {
            id: withdrawal.id,

            kind: withdrawal.kind,

            status: withdrawal.status,

            requestedAt:
              withdrawal.requestedAt.toISOString(),

            deadlineAt:
              withdrawal.deadlineAt.toISOString(),

            completedAt:
              withdrawal.completedAt
                ?.toISOString() ?? null,
          }
        : null,

      invitationAvailable:
      isConfirmed &&

      registration.registeredRevision !== null &&

      registration.confirmedAt !== null &&

      invitationKind !== null &&

      invitation !== null,

    canCancel:
      isAttendee &&

      beforeCutoff &&

      !unresolvedAttempt &&

      !unresolvedRefund &&

      !activeWithdrawal &&

      (
        (
          isConfirmed &&

          registration.amountDue.isZero()
        ) ||

        (
          isPending &&

          registration.paymentStatus !== 'PAID'
        )
      ),

    canPay:
      isAttendee &&

      isPending &&

      beforeCutoff &&

      availability.allowed &&

      !registration.amountDue.isZero() &&

      !unresolvedAttempt &&

      !unresolvedRefund &&

      !activeWithdrawal,

    canRequestWithdrawal:
      isAttendee &&

      isConfirmed &&

      beforeCutoff &&

      registration.paymentStatus === 'PAID' &&

      registration.amountDue.gt(0) &&

      !unresolvedAttempt &&

      !unresolvedRefund &&

      !activeWithdrawal,

      canRequestMaterialChangeWithdrawal,

materialChangeWithdrawalDeadlineAt:
  hasMaterialChangeEntitlement
    ? event.startsAt?.toISOString() ??
      null
    : null,
  };


}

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

async findOwnRegistration(
  registrationId: string,

  accountId: string,
) {

    await this.assertActiveStudent(
  this.prisma,
  accountId,
);

const ownedRegistration =
  await this.prisma.eventRegistration.findFirst({
    where: {
      id: registrationId,
      accountId,

      participationType: 'ATTENDEE',

      status: 'PENDING_PAYMENT',
    },

    select: {
      id: true,
    },
  });

if (ownedRegistration) {
  await this.expiration.expireRegistration(
    ownedRegistration.id,
  );
}

  return this.prisma.$transaction(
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
          'Registration not found.',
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
        await tx.eventRegistration.findFirst({
          where: {
            id: registrationId,

            accountId,
          },
        });

      if (!registration) {
        throw new NotFoundException(
          'Registration not found.',
        );
      }

      const now =
        await getEventTransactionTime(tx);

      return this.buildOwnRegistrationView(
        tx,

        registration,

        now,
      );
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.ReadCommitted,
    },
  );
}

async findMyRegistrations(
  accountId: string,

  query: EventRegistrationQueryDto,
) {
  if (
    (query.page === undefined) !==
    (query.limit === undefined)
  ) {
    throw new BadRequestException(
      'Page and limit must be supplied together.',
    );
  }

  await this.assertActiveStudent(
  this.prisma,

  accountId,
);

await this.organizerParticipation
  .synchronizeUpcomingEventsForStudent(
    this.prisma,

    accountId,
  );


  const reconciliationTime =
  await getEventTransactionTime(
    this.prisma,
  );

const dueRegistrations =
  await this.prisma.eventRegistration.findMany({
    where: {
      accountId,

      participationType: 'ATTENDEE',

      status: 'PENDING_PAYMENT',

      OR: [
        {
          paymentDeadlineAt: {
            lte: reconciliationTime,
          },
        },

        {
          event: {
            registrationDeadlineAt: {
              lte: reconciliationTime,
            },
          },
        },

        {
          event: {
            startsAt: {
              lte: reconciliationTime,
            },
          },
        },
      ],
    },

    select: {
      id: true,
    },

    orderBy: {
      id: 'asc',
    },
  });

for (const registration of dueRegistrations) {
  await this.expiration.expireRegistration(
    registration.id,
  );
}

  return this.prisma.$transaction(
    async tx => {
      await this.assertActiveStudent(
        tx,

        accountId,
      );

      const now =
        await getEventTransactionTime(tx);

      const where:
        Prisma.EventRegistrationWhereInput = {
          accountId,

          ...(query.status
            ? {
                status: query.status,
              }
            : {}),

          ...(query.participationType
            ? {
                participationType:
                  query.participationType,
              }
            : {}),

          ...(query.period === 'upcoming'
            ? {
                event:
                  upcomingEventWhere(now),
              }
            : {}),

          ...(query.period === 'past'
            ? {
                event:
                  pastEventWhere(now),
              }
            : {}),
        };

      const registrations =
        await tx.eventRegistration.findMany({
          where,

          orderBy: [
            {
              registeredAt: 'desc',
            },

            {
              id: 'asc',
            },
          ],

          ...(query.page !== undefined &&
          query.limit !== undefined
            ? {
                skip:
                  (query.page - 1) *
                  query.limit,

                take:
                  query.limit,
              }
            : {}),
        });

      await lockEvents(tx, registrations.map(registration => registration.eventId));
      const viewTime = await getEventTransactionTime(tx);
      const result = [];

      for (const registration of registrations) {
        result.push(
          await this.buildOwnRegistrationView(
            tx,

            registration,

            viewTime,
          ),
        );
      }

      return result;
    },
  );
}

  private async assertPreviousSettlementResolved(
    tx: Prisma.TransactionClient,

    registrationId: string,
  ) {
    const unresolvedPayment =
      await tx.payment.findFirst({
        where: {
          eventRegistrationId:
            registrationId,

          OR: [
            {
              status: {
                in: [
                  'AWAITING_CASH',
                  'PROCESSING',
                  'CONFIRMED',
                  'REFUND_REQUIRED',
                ],
              },
            },

            {
              attempts: {
                some: {
                  status: {
                    in: [
                      'INITIATED',
                      'PROCESSING',
                      'UNKNOWN',
                      'LATE_SUCCESS_REFUND_REQUIRED',
                    ],
                  },
                },
              },
            },
          ],
        },

        select: {
          id: true,
        },
      });

    if (unresolvedPayment) {
      this.conflict(
        'PREVIOUS_PAYMENT_UNRESOLVED',

        'A previous event payment must be resolved before registering again.',
      );
    }

    const unresolvedRefund =
      await tx.eventRefund.findFirst({
        where: {
          registrationId,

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
      this.conflict(
        'PREVIOUS_REFUND_UNRESOLVED',

        'A previous refund must be completed before registering again.',
      );
    }

    const unresolvedWithdrawal =
      await tx.eventWithdrawalRequest.findFirst({
        where: {
          registrationId,

          status: {
            in: [
              'REQUESTED',
              'APPROVED',
            ],
          },
        },

        select: {
          id: true,
        },
      });

    if (unresolvedWithdrawal) {
      this.conflict(
        'PREVIOUS_WITHDRAWAL_UNRESOLVED',

        'A previous withdrawal request must be resolved before registering again.',
      );
    }
  }

 private async invalidateAttemptsWhenFull(
  tx: Prisma.TransactionClient,

  eventId: string,

  transitionId: string,

  now: Date,
) {
  const invalidationWhere:
    Prisma.PaymentAttemptWhereInput = {
      payment: {
        eventRegistration: {
          eventId,
        },
      },

      status: {
        in: [
          'INITIATED',
          'PROCESSING',
          'UNKNOWN',
        ],
      },

      eventInvalidatedAt: null,
    };


  await tx.paymentAttempt.updateMany({
    where:
      invalidationWhere,

    data: {
      eventInvalidatedAt:
        now,

      eventInvalidationReason:
        'CAPACITY_FILLED',
    },
  });

  await notifyPendingCapacityReached(tx, eventId, transitionId, now);
}

private async withTransactionRetry<T>(
  operation: () => Promise<T>,
): Promise<T> {
  const maximumAttempts = 3;

  for (
    let attempt = 1;
    attempt <= maximumAttempts;
    attempt++
  ) {
    try {
      return await operation();
    } catch (error) {
      const retryable =
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034';

      if (
        !retryable ||
        attempt === maximumAttempts
      ) {
        throw error;
      }

      await new Promise<void>(resolve => {
        setTimeout(
          resolve,
          attempt * 25,
        );
      });
    }
  }

  throw new Error(
    'Transaction retry limit exceeded.',
  );
}


  async register(
    eventId: string,

    accountId: string,
  ) {
 const result = await this.withTransactionRetry(
  () => this.prisma.$transaction(
      async tx => {
       await lockEventWithClubs(
  tx,
  eventId,
);

await this.assertActiveStudent(
  tx,
  accountId,
);

await this.organizerParticipation
  .synchronizeOrganizers(
    tx,
    eventId,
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

        /*
         * Check active student identity
         * before allowing lifecycle writes.
         */
        await this.assertActiveStudent(
                tx,
                accountId,
                );
        /*
         * Reconcile effective organizer roles
         * before evaluating ordinary registration.
         */
        await this.organizerParticipation
          .synchronizeOrganizers(
            tx,

            eventId,
          );

        const now =
          await getEventTransactionTime(tx);

        const event =
          await tx.event.findUnique({
            where: {
              id: eventId,
            },
          });

        if (!event) {
          throw new NotFoundException(
            'Event not found.',
          );
        }

        const quote =
          await this.eligibility
            .evaluateStudentEligibility(
              tx,

              eventId,

              accountId,

              now,
            );

                if (quote.isOrganizer) {
                    return {
                        organizerConflict: true as const,
                    };
            }

        let existing =
          await tx.eventRegistration.findUnique({
            where: {
              eventId_accountId: {
                eventId,

                accountId,
              },
            },
          });

          if (
  existing?.participationType ===
    'ATTENDEE' &&

  existing.status ===
    'PENDING_PAYMENT'
) {
  await this.expiration.expireUnderEventLock(
    tx,
    existing.id,
  );

  existing =
    await tx.eventRegistration.findUnique({
      where: {
        eventId_accountId: {
          eventId,
          accountId,
        },
      },
    });

  if (existing?.status === 'EXPIRED') {
    const reconciledAt =
      await getEventTransactionTime(tx);

    return this.buildOwnRegistrationView(
      tx,
      existing,
      reconciledAt,
    );
  }
}

        /*
         * Repeated registration requests must
         * preserve existing registration and price.
         */
        if (
          existing &&

          existing.participationType ===
            'ATTENDEE' &&

          (
            existing.status ===
              'CONFIRMED' ||

            existing.status ===
              'PENDING_PAYMENT'
          )
        ) {
         return this.buildOwnRegistrationView(
            tx,
            existing,
            now,
            );
        }

        const capacity =
          await getEventCapacity(
            tx,

            eventId,

            event.capacity,
          );

        const availability =
          evaluateRegistrationAvailability(
            event,

            now,

            capacity.isFull,
          );

        if (!availability.allowed) {
          this.conflict(
            availability.reason ??
              'EVENT_NOT_OPEN',

            'This event is not currently accepting registrations.',
          );
        }

        if (
          !quote.eligible ||

          quote.amount === null ||

          (
            quote.tier !== 'MEMBER' &&
            quote.tier !== 'NON_MEMBER'
          )
        ) {
          throw new ForbiddenException({
            code: 'INELIGIBLE',

            message:
              'The student is not eligible for this event.',

            reasons: quote.reasons,
          });
        }

        if (existing) {
          await this.assertPreviousSettlementResolved(
            tx,

            existing.id,
          );

        await tx.eventInvitation.updateMany({
            where: {
              registrationId: existing.id,

              generation:
                existing.generation,

              revokedAt: null,
            },

            data: {
              revokedAt: now,
            },
          });
        }

        const finalNow =
  await getEventTransactionTime(tx);

        const finalAvailability =
        evaluateRegistrationAvailability(
            event,
            finalNow,
            capacity.isFull,
        );

        if (!finalAvailability.allowed) {
        this.conflict(
            finalAvailability.reason ??
            'EVENT_NOT_OPEN',

            'This event is no longer accepting registrations.',
        );
        }

        await this.assertActiveStudent(
        tx,
        accountId,
        );

        const finalQuote =
        await this.eligibility.evaluateStudentEligibility(
            tx,
            eventId,
            accountId,
            finalNow,
        );

        if (finalQuote.isOrganizer) {
        await this.organizerParticipation
            .synchronizeOrganizers(
            tx,
            eventId,
            );

        return {
            organizerConflict: true as const,
        };
        }

        if (
        !finalQuote.eligible ||
        finalQuote.amount === null ||
        (
            finalQuote.tier !== 'MEMBER' &&
            finalQuote.tier !== 'NON_MEMBER'
        )
        ) {
        throw new ForbiddenException({
            code: 'INELIGIBLE',
            message:
            'The student is no longer eligible for this event.',
            reasons: finalQuote.reasons,
        });
        }

       const amountDue = new Prisma.Decimal(finalQuote.amount);

        const isFree =
          amountDue.isZero();

        const generation =
          existing
            ? existing.generation + 1
            : 1;

        const data = {
          generation,

          participationType:
            'ATTENDEE' as const,

          quotedTier: finalQuote.tier,

          amountDue,

          currency:
            event.currency,

          status:
            isFree
              ? 'CONFIRMED' as const
              : 'PENDING_PAYMENT' as const,

          paymentStatus:
            isFree
              ? 'NOT_REQUIRED' as const
              : 'PENDING' as const,

          registeredRevision:
            event.revision,

          eligibilitySnapshot:
            finalQuote.eligibilitySnapshot as Prisma.InputJsonValue,

          registeredAt:
            finalNow,

          confirmedAt:
            isFree
              ? finalNow
              : null,

          paymentDeadlineAt:
            event.registrationDeadlineAt,

          cancelledAt:
            null,

          endReason:
            null,

          organizerClubIds:
            Prisma.DbNull,
        };

        const registration =
          existing
            ? await tx.eventRegistration.update({
                where: {
                  id: existing.id,
                },

                data,
              })
            : await tx.eventRegistration.create({
                data: {
                  eventId,

                  accountId,

                  ...data,
                },
              });

        await this.lifecycle.appendHistory(
          tx,

          {
            registration,

            kind: 'CREATED',

            revision:
              event.revision,

            occurredAt:
              finalNow,

            actorId:
              accountId,
          },
        );

        if (isFree) {
          await this.lifecycle.appendHistory(
            tx,

            {
              registration,

              kind: 'CONFIRMED',

              revision:
                event.revision,

              occurredAt:
                finalNow,

              actorId:
                accountId,
            },
          );

          const updatedCapacity =
            await getEventCapacity(
              tx,

              eventId,

              event.capacity,
            );

          if (updatedCapacity.isFull) {
            await this.invalidateAttemptsWhenFull(
              tx,

              eventId,

              `attendee:${registration.id}:${registration.generation}`,

              finalNow,
            );
          }
        }

      return this.buildOwnRegistrationView(
            tx,
            registration,
            finalNow,
            );
      },

                {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    ),
  );

  if ('organizerConflict' in result) {
      this.conflict(
        'ORGANIZER_PARTICIPATION',
        'Organizers do not need ordinary event registration.',
      );
    }

    return result;
  }
}
