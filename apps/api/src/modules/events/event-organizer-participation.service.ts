import { Injectable } from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  EventCollaborationStatus,
  EventParticipationType,
  EventRegistrationStatus,
  EventRegistrationTier,
  EventRegistrationHistoryKind,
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
  lockEvent,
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

import {
  revokeRegistrationInvitations,
} from '../../shared/events/event-invitation-lifecycle';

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
  const readStringArray = (
  value: unknown,
): string[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === 'string',
      )
    : [];

const mergeIds = (
  previous: unknown,
  additional: readonly string[],
): string[] =>
  [
    ...new Set([
      ...readStringArray(previous),
      ...additional,
    ]),
  ].sort();

const storedSnapshot =
  existing.eligibilitySnapshot !== null &&
  typeof existing.eligibilitySnapshot === 'object' &&
  !Array.isArray(existing.eligibilitySnapshot)
    ? existing.eligibilitySnapshot
    : {};

const mergedClubIds = mergeIds(
  mergeIds(
    existing.organizerClubIds,
    readStringArray(storedSnapshot.organizerClubIds),
  ),
  organizer.clubIds,
);

const mergedAppointmentIds = mergeIds(
  storedSnapshot.organizerAppointmentIds,
  organizer.appointmentIds,
);

const mergedMembershipIds = mergeIds(
  storedSnapshot.organizerMembershipIds,
  organizer.membershipIds,
);

if (
  JSON.stringify(existing.organizerClubIds) ===
    JSON.stringify(mergedClubIds) &&
  JSON.stringify(storedSnapshot.organizerClubIds) ===
    JSON.stringify(mergedClubIds) &&
  JSON.stringify(storedSnapshot.organizerAppointmentIds) ===
    JSON.stringify(mergedAppointmentIds) &&
  JSON.stringify(storedSnapshot.organizerMembershipIds) ===
    JSON.stringify(mergedMembershipIds)
) {
  return existing;
}

const updatedSnapshot: Prisma.InputJsonObject = {
  ...storedSnapshot,

  organizerClubIds:
    mergedClubIds,

  organizerAppointmentIds:
    mergedAppointmentIds,

  organizerMembershipIds:
    mergedMembershipIds,
};

return tx.eventRegistration.update({
  where: {
    id: existing.id,
  },

  data: {
    organizerClubIds:
      mergedClubIds,

    eligibilitySnapshot:
      updatedSnapshot,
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
       await revokeRegistrationInvitations(
      tx,
      existing.id,
      now,
      existing.generation,
    );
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

/**
 * Captures organizer participation at an approved
 * event publication or collaboration addition.
 *
 * Existing organizer participation is permanent
 * and is never revoked by later board changes.
 *
 * Callers must hold the required participating
 * club locks and event lock.
 *
 * This method must only be invoked from:
 *
 * 1. Initial event publication.
 * 2. Application of an approved material revision
 *    introducing new collaborating clubs.
 */
async assignOrganizers(
  tx: EventTransaction,

  eventId: string,

  capturedAt: Date,

  addedClubIds?: readonly string[],
): Promise<void> {
  await lockEvent(
    tx,
    eventId,
  );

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

  if (
    event.status !== EventStatus.PUBLISHED ||
    event.legacyHistorical ||
    event.cancelledAt !== null ||
    !event.startsAt ||
    event.startsAt <= capturedAt
  ) {
    throw new Error(
      'Organizer assignment requires an eligible published event.',
    );
  }

  const participatingClubIds =
    getParticipatingEventClubIds(event);

  const participatingClubSet =
    new Set(participatingClubIds);

  const targetClubIds =
    addedClubIds === undefined
      ? participatingClubIds
      : [...new Set(addedClubIds)]
          .filter(
            clubId =>
              participatingClubSet.has(clubId),
          )
          .sort();

  if (targetClubIds.length === 0) {
    return;
  }

  const organizers =
    await this.getEffectiveOrganizers(
      tx,
      targetClubIds,
      capturedAt,
    );

  if (organizers.length === 0) {
    return;
  }

  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId,

        accountId: {
          in: organizers.map(
            organizer => organizer.accountId,
          ),
        },
      },
    });

  const registrationsByAccount =
    new Map(
      registrations.map(
        registration => [
          registration.accountId,
          registration,
        ],
      ),
    );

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
      capturedAt,
    );
  }
}
}
