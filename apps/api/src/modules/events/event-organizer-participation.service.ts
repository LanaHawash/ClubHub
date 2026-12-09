import { Injectable } from '@nestjs/common';
import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  AccountRole,
  AccountStatus,
  EventCollaborationStatus,
  EventParticipationType,
  EventRegistrationStatus,
  EventRegistrationTier,
  EventRegistrationHistoryKind,
  EventRegistrationEndReason,
  EventPaymentStatus,
  EventPaymentInvalidationReason,
  EventRefundReason,
  EventRefundStatus,
  EventStatus,
  PaymentStatus,
  PaymentAttemptStatus,
  Prisma,
} from '../../generated/prisma/client';


import type {
  EventRegistration,
} from '../../generated/prisma/client';

import {
  EventRegistrationLifecycleService,
} from './event-registration-lifecycle.service';

import {
  getEventTransactionTime,
  lockEvent,
  lockEventWithClubs,
} from '../../shared/events/event-lock';

import type {
  EventTransaction,
} from '../../shared/events/event-lock';

import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';

import {
  notifyEventFinancialTransition,
} from '../../shared/events/event-financial-notifications';

export interface EventParticipatingClubInput {
  clubId: string;

  revision: number;

  collaborators: readonly {
    clubId: string;
    status: EventCollaborationStatus;
    acceptedRevision: number | null;
  }[];
}

export interface EffectiveOrganizer {
  accountId: string;

  studentId: string;

  clubIds: string[];

  appointmentIds: string[];

  membershipIds: string[];
}

/**
 * Returns the primary organizer and accepted
 * collaborators of the current approved revision.
 */
export function getParticipatingEventClubIds(
  event: EventParticipatingClubInput,
): string[] {
  return [
    ...new Set([
      event.clubId,

      ...event.collaborators
        .filter(
          (collaborator) =>
            collaborator.status ===
              EventCollaborationStatus.ACCEPTED &&
            collaborator.acceptedRevision ===
              event.revision,
        )
        .map(
          (collaborator) =>
            collaborator.clubId,
        ),
    ]),
  ].sort();
}

@Injectable()
export class EventOrganizerParticipationService {
  /**
   * Identifies effective board members of the
   * primary club and current accepted collaborators.
   *
   * Organizer qualification does not require
   * a club administrator assignment.
   *
   * Callers performing participation writes must
   * hold the required transaction locks.
   */

        constructor(
        private readonly lifecycle:
            EventRegistrationLifecycleService,
        ) {}


  async getEffectiveOrganizers(
    tx: EventTransaction,

    participatingClubIds: readonly string[],

    now: Date,
  ): Promise<EffectiveOrganizer[]> {
    const clubIds = [
      ...new Set(participatingClubIds),
    ].sort();

    if (clubIds.length === 0) {
      return [];
    }

    const today = getLocalBoardDate(now);

    const appointments =
      await tx.boardAppointment.findMany({
        where: {
          clubId: {
            in: clubIds,
          },

          club: {
            status: 'ACTIVE',
          },

          endedAt: null,

          startDate: {
            lte: today,
          },

          OR: [
            {
              endDate: null,
            },

            {
              endDate: {
                gte: today,
              },
            },
          ],

          student: {
            account: {
              is: {
                role: AccountRole.STUDENT,

                status: AccountStatus.ACTIVE,
              },
            },
          },
        },

        select: {
          id: true,

          clubId: true,

          studentId: true,

          student: {
            select: {
              account: {
                select: {
                  id: true,
                },
              },

              memberships: {
                where: {
                  clubId: {
                    in: clubIds,
                  },

                  activatedAt: {
                    lte: now,
                  },

                  expiresAt: {
                    gt: now,
                  },
                },

                select: {
                  id: true,

                  clubId: true,
                },
              },
            },
          },
        },

        orderBy: [
          {
            studentId: 'asc',
          },

          {
            clubId: 'asc',
          },

          {
            id: 'asc',
          },
        ],
      });

    const organizers = new Map<
      string,
      EffectiveOrganizer
    >();

    for (const appointment of appointments) {
      const account =
        appointment.student.account;

      if (!account) {
        continue;
      }

      const qualifyingMemberships =
        appointment.student.memberships.filter(
          (membership) =>
            membership.clubId ===
            appointment.clubId,
        );

      if (qualifyingMemberships.length === 0) {
        continue;
      }

      let organizer = organizers.get(
        account.id,
      );

      if (!organizer) {
        organizer = {
          accountId: account.id,

          studentId: appointment.studentId,

          clubIds: [],

          appointmentIds: [],

          membershipIds: [],
        };

        organizers.set(
          account.id,

          organizer,
        );
      }

      organizer.clubIds.push(
        appointment.clubId,
      );

      organizer.appointmentIds.push(
        appointment.id,
      );

      organizer.membershipIds.push(
        ...qualifyingMemberships.map(
          (membership) => membership.id,
        ),
      );
    }

    return [...organizers.values()]
      .map((organizer) => ({
        accountId: organizer.accountId,

        studentId: organizer.studentId,

        clubIds: [
          ...new Set(organizer.clubIds),
        ].sort(),

        appointmentIds: [
          ...new Set(organizer.appointmentIds),
        ].sort(),

        membershipIds: [
          ...new Set(organizer.membershipIds),
        ].sort(),
      }))
      .sort(
        (first, second) =>
          first.accountId.localeCompare(
            second.accountId,
          ),
      );
  }

  /**
   * Retrieves effective organizer qualification
   * for one student account.
   */
  async getEffectiveOrganizer(
    tx: EventTransaction,

    participatingClubIds: readonly string[],

    accountId: string,

    now: Date,
  ): Promise<EffectiveOrganizer | null> {
    const organizers =
      await this.getEffectiveOrganizers(
        tx,

        participatingClubIds,

        now,
      );

    return organizers.find(
      (organizer) =>
        organizer.accountId === accountId,
    ) ?? null;
  }

  /**
 * Preserves financial evidence belonging to the
 * previous attendee generation.
 *
 * No external provider calls are performed here.
 * Captured payments create persistent refund obligations.
 */
private async reconcileConvertedAttendeePayments(
  tx: EventTransaction,

  registration: EventRegistration,

  now: Date,
): Promise<void> {
  const paymentWhere = {
    eventRegistrationId: registration.id,

    eventRegistrationGeneration:
      registration.generation,
  };

  await tx.eventWithdrawalRequest.updateMany({
  where: {
    registrationId: registration.id,
    generation: registration.generation,

     kind: 'VOLUNTARY',

    status: {
      in: [
        'REQUESTED',
        'APPROVED',
      ],
    },
  },

  data: {
    status: 'SUPERSEDED',

    decidedAt: now,

    decisionNote:
      'Attendee participation replaced by effective organizer qualification.',
  },
});

await tx.eventWithdrawalRequest.updateMany({
  where: {
    registrationId:
      registration.id,

    generation:
      registration.generation,

    kind:
      'MATERIAL_CHANGE',

    status: {
      in: [
        'REQUESTED',

        'APPROVED',
      ],
    },
  },

  data: {
    status:
      'SUPERSEDED',
  },
});

  await tx.paymentAttempt.updateMany({
    where: {
      ...paymentWhere,

      eventInvalidatedAt: null,

      status: {
        in: [
          PaymentAttemptStatus.INITIATED,
          PaymentAttemptStatus.PROCESSING,
          PaymentAttemptStatus.UNKNOWN,
        ],
      },
    },

    data: {
      eventInvalidatedAt: now,

      eventInvalidationReason:
        EventPaymentInvalidationReason
          .REGISTRATION_TERMINATED,
    },
  });

  /*
   * Uncollected cash payments cannot remain payable
   * after conversion to organizer participation.
   */
  await tx.payment.updateMany({
    where: {
      ...paymentWhere,

      status:
        PaymentStatus.AWAITING_CASH,
    },

    data: {
      status: PaymentStatus.EXPIRED,
    },
  });

  /*
   * Processing online payments remain available
   * for provider reconciliation.
   *
   * They must never confirm the new organizer
   * generation or resurrect the previous seat.
   */
  const capturedPayments =
    await tx.payment.findMany({
      where: {
        ...paymentWhere,

        status: {
          in: [
            PaymentStatus.CONFIRMED,
            PaymentStatus.REFUND_REQUIRED,
          ],
        },
      },

      include: {
        eventRefund: true,
      },
    });

  for (const payment of capturedPayments) {
    const refund =await tx.eventRefund.upsert({
    where: {
      paymentId: payment.id,
    },

    update:
  payment.eventRefund &&

  payment.eventRefund.status !==
    'COMPLETED' &&

  (
    payment.eventRefund.reason ===
      'VOLUNTARY' ||

    payment.eventRefund.reason ===
      'MATERIAL_CHANGE'
  )
    ? {
        reason:
          EventRefundReason
            .ORGANIZER_CONVERSION,

        ...(payment.eventRefund.status === 'EXPIRED'
          ? {
              status:
                EventRefundStatus.REQUIRED,
            }
          : {}),
      }
    : {},
        create: {
          paymentId: payment.id,

          registrationId:
            registration.id,

          generation:
            registration.generation,

          reason:
            EventRefundReason
              .ORGANIZER_CONVERSION,

          amount: payment.amount,

          currency: payment.currency,

          method: payment.method,

          status:
            EventRefundStatus.REQUIRED,

          idempotencyKey:
            `event-refund:${payment.id}`,

          requestedAt: now,
        },
      });

      if (
  refund.status === 'REQUIRED' ||

  refund.status === 'FAILED'
) {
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
        `organizer-conversion:${refund.id}`,

      occurredAt:
        now,
    },
  );

  if (refund.method === 'IN_PERSON') {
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
          `organizer-conversion:${refund.id}`,

        occurredAt:
          now,
      },
    );
  }
}

    /*
     * Preserve previously completed refunds.
     * Do not recreate or reopen an existing refund.
     */
    if (
      refund.status !==
      EventRefundStatus.COMPLETED
    ) {
      await tx.payment.update({
        where: {
          id: payment.id,
        },

        data: {
          status:
            PaymentStatus.REFUND_REQUIRED,
        },
      });
    }
  }
}

private async createOrConvertOrganizer(
  tx: EventTransaction,

  event: {
    id: string;
    revision: number;
    currency: string;
  },

  organizer: EffectiveOrganizer,

  existing: EventRegistration | null,

  now: Date,
): Promise<EventRegistration> {
  /*
   * An existing active organizer keeps the same
   * registration generation.
   */
  if (
    existing &&
    existing.participationType ===
      EventParticipationType.ORGANIZER &&
    existing.status ===
      EventRegistrationStatus.CONFIRMED
  ) {
    const currentClubIds =
      existing.organizerClubIds;

    if (
      JSON.stringify(currentClubIds) ===
      JSON.stringify(organizer.clubIds)
    ) {
      return existing;
    }

    return tx.eventRegistration.update({
      where: {
        id: existing.id,
      },

      data: {
        organizerClubIds:
          organizer.clubIds,
      },
    });
  }

  const isAttendeeConversion =
    existing !== null &&
    existing.participationType ===
      EventParticipationType.ATTENDEE &&
    (
      existing.status ===
        EventRegistrationStatus.CONFIRMED ||
      existing.status ===
        EventRegistrationStatus.PENDING_PAYMENT
    );

  if (existing) {
    if (isAttendeeConversion) {
      await this.lifecycle.appendHistory(
        tx,

        {
          registration: existing,

          kind:
            EventRegistrationHistoryKind
              .CONVERTED,

          revision: event.revision,

          occurredAt: now,

          reason:
            'EFFECTIVE_BOARD_APPOINTMENT',
        },
      );

      await this.reconcileConvertedAttendeePayments(
        tx,

        existing,

        now,
      );
    }

    /*
     * Previous generation invitations must not
     * grant access to the new generation.
     */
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

  const eligibilitySnapshot:
    Prisma.InputJsonObject = {
      evaluatedAt: now.toISOString(),

      eventRevision: event.revision,

      tier: EventRegistrationTier.ORGANIZER,

      amount: '0.00',

      currency: event.currency,

      organizerClubIds:
        organizer.clubIds,

      organizerAppointmentIds:
        organizer.appointmentIds,

      organizerMembershipIds:
        organizer.membershipIds,

      academicRestrictionExempt: true,
    };

  const data = {
    participationType:
      EventParticipationType.ORGANIZER,

    generation:
      existing
        ? existing.generation + 1
        : 1,

    quotedTier:
      EventRegistrationTier.ORGANIZER,

    currency: event.currency,

    eligibilitySnapshot,

    registeredRevision:
      event.revision,

    paymentDeadlineAt: null,

    registeredAt: now,

    confirmedAt: now,

    cancelledAt: null,

    endReason: null,

    organizerClubIds:
      organizer.clubIds,

    status:
      EventRegistrationStatus.CONFIRMED,

    paymentStatus:
      EventPaymentStatus.NOT_REQUIRED,

    amountDue:
      new Prisma.Decimal('0.00'),
  };

  const registration = existing
    ? await tx.eventRegistration.update({
        where: {
          id: existing.id,
        },

        data,
      })
    : await tx.eventRegistration.create({
        data: {
          eventId: event.id,

          accountId:
            organizer.accountId,

          ...data,
        },
      });

  await this.lifecycle.appendHistory(
    tx,

    {
      registration,

      kind:
        EventRegistrationHistoryKind.CREATED,

      revision: event.revision,

      occurredAt: now,

      reason:
        'AUTOMATIC_ORGANIZER_PARTICIPATION',
    },
  );

  await this.lifecycle.appendHistory(
    tx,

    {
      registration,

      kind:
        EventRegistrationHistoryKind.CONFIRMED,

      revision: event.revision,

      occurredAt: now,

      reason:
        'ORGANIZER_FEE_EXEMPTION',
    },
  );

  return registration;
}


private async revokeOrganizer(
  tx: EventTransaction,

  registration: EventRegistration,

  revision: number,

  now: Date,
): Promise<void> {
  const revoked =
    await tx.eventRegistration.update({
      where: {
        id: registration.id,
      },

      data: {
        status:
          EventRegistrationStatus.CANCELLED,

        cancelledAt: now,

        endReason:
          EventRegistrationEndReason
            .ORGANIZER_REVOKED,
      },
    });

  await tx.eventInvitation.updateMany({
  where: {
    registrationId: registration.id,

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
      registration: revoked,

      kind:
        EventRegistrationHistoryKind.REVOKED,

      revision,

      occurredAt: now,

      reason:
        'NO_EFFECTIVE_BOARD_APPOINTMENT',
    },
  );
}

/**
 * Synchronizes organizer participation against
 * current effective board qualification.
 *
 * The caller must acquire participating club locks
 * first whenever required by the surrounding operation.
 *
 * Use READ COMMITTED for the surrounding transaction
 * so reads after the event lock see committed changes.
 */
async synchronizeOrganizers(
  tx: EventTransaction,

  eventId: string,
) {
  await lockEvent(
    tx,

    eventId,
  );

  const now =
    await getEventTransactionTime(tx);

  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      select: {
        id: true,

        clubId: true,

        revision: true,

        status: true,

        startsAt: true,

        currency: true,

        cancelledAt: true,

        legacyHistorical: true,

        collaborators: {
          select: {
            clubId: true,

            status: true,

            acceptedRevision: true,
          },
        },
      },
    });

  /*
   * Organizer participation becomes historical
   * when the event starts.
   */
  if (
    event.status !== EventStatus.PUBLISHED ||
    event.legacyHistorical ||
    event.cancelledAt !== null ||
    !event.startsAt ||
    event.startsAt <= now
  ) {
    return {
      synchronized: false,

      effectiveOrganizerCount: 0,

      revokedCount: 0,
    };
  }

  const participatingClubIds =
    getParticipatingEventClubIds(event);

  const organizers =
    await this.getEffectiveOrganizers(
      tx,

      participatingClubIds,

      now,
    );

  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId,
      },
    });

  const registrationsByAccount =
    new Map(
      registrations.map(
        (registration) => [
          registration.accountId,

          registration,
        ],
      ),
    );

  const effectiveAccountIds =
    new Set(
      organizers.map(
        (organizer) => organizer.accountId,
      ),
    );

   const mutationTime =
  await getEventTransactionTime(tx);

if (mutationTime >= event.startsAt) {
  return {
    synchronized: false,

    effectiveOrganizerCount: 0,

    revokedCount: 0,
  };
}

  let revokedCount = 0;

  for (const registration of registrations) {
    if (
      registration.participationType ===
        EventParticipationType.ORGANIZER &&

      registration.status ===
        EventRegistrationStatus.CONFIRMED &&

      !effectiveAccountIds.has(
        registration.accountId,
      )
    ) {
      await this.revokeOrganizer(
        tx,

        registration,

        event.revision,

        now,
      );

      revokedCount += 1;
    }
  }

  for (const organizer of organizers) {
    const existing =
      registrationsByAccount.get(
        organizer.accountId,
      ) ?? null;

    await this.createOrConvertOrganizer(
      tx,

      event,

      organizer,

      existing,

      now,
    );
  }

  return {
    synchronized: true,

    effectiveOrganizerCount:
      organizers.length,

    revokedCount,
  };
}


/**
 * Reconciles upcoming published events affected
 * by a change to a club's board or membership.
 *
 * Each event is processed in its own transaction.
 *
 * Must be called outside the originating club
 * mutation transaction.
 */
async synchronizeUpcomingEventsForClub(
  prisma: PrismaService,

  clubId: string,
) {
  const events =
    await prisma.$queryRaw<
      { id: string }[]
    >`
      SELECT DISTINCT e."id"
      FROM "Event" e
      WHERE e."status" = 'PUBLISHED'
        AND e."legacyHistorical" = false
        AND e."cancelledAt" IS NULL
        AND e."startsAt" > clock_timestamp()
        AND (
          e."clubId" = ${clubId}::uuid
          OR EXISTS (
            SELECT 1
            FROM "EventClub" ec
            WHERE ec."eventId" = e."id"
              AND ec."clubId" = ${clubId}::uuid
              AND ec."status" = 'ACCEPTED'
              AND ec."acceptedRevision" = e."revision"
          )
        )
      ORDER BY e."id" ASC
    `;

  let synchronizedCount = 0;

  const failedEventIds: string[] = [];

  for (const event of events) {
    try {
      const result =
        await prisma.$transaction(
          async tx => {
            await lockEventWithClubs(
              tx,

              event.id,
            );

            return this.synchronizeOrganizers(
              tx,

              event.id,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel.ReadCommitted,
          },
        );

      if (result.synchronized) {
        synchronizedCount += 1;
      }
    } catch {
      failedEventIds.push(event.id);
    }
  }

  if (failedEventIds.length > 0) {
    throw new Error(
      `Organizer reconciliation failed for events: ${failedEventIds.join(', ')}`,
    );
  }

  return {
    affectedEventCount: events.length,

    synchronizedCount,
  };
}

async synchronizeUpcomingEventsForStudent(
  prisma: PrismaService,

  accountId: string,
) {
  const events =
    await prisma.$queryRaw<
      { id: string }[]
    >`
      SELECT DISTINCT e."id"
      FROM "Event" e
      WHERE e."status" = 'PUBLISHED'
        AND e."legacyHistorical" = false
        AND e."cancelledAt" IS NULL
        AND e."startsAt" > clock_timestamp()
        AND (
          EXISTS (
            SELECT 1
            FROM "EventRegistration" er
            WHERE er."eventId" = e."id"
              AND er."accountId" = ${accountId}::uuid
              AND er."participationType" = 'ORGANIZER'
              AND er."status" = 'CONFIRMED'
          )
          OR EXISTS (
            SELECT 1
            FROM "BoardAppointment" ba
            JOIN "Account" a
              ON a."universityStudentId" = ba."studentId"
            WHERE a."id" = ${accountId}::uuid
              AND a."role" = 'STUDENT'
              AND a."status" = 'ACTIVE'
              AND ba."endedAt" IS NULL
              AND (
                ba."clubId" = e."clubId"
                OR EXISTS (
                  SELECT 1
                  FROM "EventClub" ec
                  WHERE ec."eventId" = e."id"
                    AND ec."clubId" = ba."clubId"
                    AND ec."status" = 'ACCEPTED'
                    AND ec."acceptedRevision" = e."revision"
                )
              )
          )
        )
      ORDER BY e."id" ASC
    `;

  for (const event of events) {
    await prisma.$transaction(
      async tx => {
        await lockEventWithClubs(
          tx,

          event.id,
        );

        await this.synchronizeOrganizers(
          tx,

          event.id,
        );
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }
}

}
