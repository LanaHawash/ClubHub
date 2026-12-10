import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';


import {
  AccountRole,
  AccountStatus,
  EventCollaborationStatus,
  EventEligibility,
  EventParticipationType,
  EventRegistrationStatus,
  EventRegistrationTier,
} from '../../generated/prisma/client';


import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  getEventTransactionTime,
  lockEventWithClubs,
} from '../../shared/events/event-lock';

import type {
  EventTransaction,
} from '../../shared/events/event-lock';

import {
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  evaluateRegistrationAvailability,
} from '../../shared/events/event-registration-state';

import {
  publicEventVisibilityWhere,
  getEventRegistrationState,
} from './event-public-state';

@Injectable()
export class EventEligibilityService {
  constructor(
  private readonly prisma: PrismaService,

) {}

  async getStudentEligibility(
    eventId: string,
    accountId: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {

        await lockEventWithClubs(
  tx,

  eventId,
);
        const now =
          await getEventTransactionTime(tx);


      const result =  await this.evaluateStudentEligibility(
        tx,
        eventId,
        accountId,
        now,
      );
    return {
      eventId: result.eventId,

      eligible: result.eligible,

      reasons: result.reasons,

      isMember: result.isMember,

      isOrganizer: result.isOrganizer,

      tier: result.tier,

      amount: result.amount,

      currency: result.currency,

      registrationState:
        result.registrationState,

      canRegister: result.canRegister,

      availability: result.availability,

      ownRegistration:
        result.ownRegistration,

      registeredRevision:
        result.registeredRevision,
    };

          },
        );
      }

  /**
   * Evaluates eligibility inside a caller-provided
   * transaction.
   *
   * Registration writers must acquire the event
   * row lock before calling this method.
   */
  async evaluateStudentEligibility(
    tx: EventTransaction,
    eventId: string,
    accountId: string,
    now: Date,
  ) {
    const event = await tx.event.findFirst({
      where: {
        id: eventId,

        ...publicEventVisibilityWhere(now),
      },

      select: {
        id: true,
        clubId: true,
        revision: true,
        status: true,

        legacyHistorical: true,

        startsAt: true,
        endsAt: true,
        startDate: true,
        endDate: true,

        registrationOpen: true,
        registrationDeadlineAt: true,
        registrationFrozenAt: true,
        cancelledAt: true,

        capacity: true,

        eligibility: true,

        isFree: true,
        memberFee: true,
        nonMemberFee: true,
        currency: true,

        eligibleFaculties: {
          select: {
            facultyId: true,
          },
        },

        eligibleMajors: {
          select: {
            majorId: true,
          },
        },

        collaborators: {
          where: {
            status:
              EventCollaborationStatus.ACCEPTED,
          },

          select: {
            clubId: true,
            acceptedRevision: true,
          },
        },
      },
    });

    if (!event) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    const capacity = await getEventCapacity(
      tx,
      event.id,
      event.capacity,
    );

    const registrationState =
      getEventRegistrationState(
        event,
        now,
        capacity.isFull,
      );

    const availability =
      evaluateRegistrationAvailability(
        event,
        now,
        capacity.isFull,
      );

    const account = await tx.account.findUnique({
      where: {
        id: accountId,
      },

      select: {
        role: true,
        status: true,

        universityStudent: {
          select: {
            id: true,
            majorId: true,

            major: {
              select: {
                facultyId: true,
              },
            },
          },
        },
      },
    });

    const availabilityView = {
      capacity: capacity.capacity,

      confirmedAttendeeCount:
        capacity.confirmedAttendeeCount,

      remainingSeats:
        capacity.remainingSeats,

      isFull: capacity.isFull,

      frozen:
        event.registrationFrozenAt !== null,

      cutoffAt:
        event.registrationDeadlineAt?.toISOString()
        ?? null,
    };

    if (
      !account ||
      account.role !== AccountRole.STUDENT ||
      account.status !== AccountStatus.ACTIVE ||
      !account.universityStudent
    ) {
      return {
        eventId: event.id,

        eligible: false,

        reasons: ['INACTIVE_ACCOUNT'],

        isMember: false,

        isOrganizer: false,

        tier: null,

        amount: null,

        currency: event.currency,

        registrationState,

        canRegister: false,

        availability: availabilityView,

        ownRegistration: null,

        eligibilitySnapshot: null,

        registeredRevision: event.revision,
      };
    }

    const student = account.universityStudent;

    const participatingClubIds = [
      ...new Set([
        event.clubId,

        ...event.collaborators
          .filter(
            (item) =>
              item.acceptedRevision === event.revision,
          )
          .map((item) => item.clubId),
      ]),
    ].sort();

    const qualifyingMemberships =
      await tx.membership.findMany({
        where: {
          studentId: student.id,

          clubId: {
            in: participatingClubIds,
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
          activatedAt: true,
          expiresAt: true,
        },

        orderBy: [
          {
            clubId: 'asc',
          },
          {
            id: 'asc',
          },
        ],
      });

    const qualifyingClubIds = [
      ...new Set(
        qualifyingMemberships.map(
          (membership) => membership.clubId,
        ),
      ),
    ].sort();

    const isMember =
      qualifyingMemberships.length > 0;

    const facultyRestricted =
      event.eligibleFaculties.length > 0;

    const majorRestricted =
      event.eligibleMajors.length > 0;

    const matchesFaculty =
      event.eligibleFaculties.some(
        (item) =>
          item.facultyId === student.major.facultyId,
      );

    const matchesMajor =
      event.eligibleMajors.some(
        (item) =>
          item.majorId === student.majorId,
      );

    const matchesAcademicEligibility =
      (
        !facultyRestricted &&
        !majorRestricted
      ) ||
      matchesFaculty ||
      matchesMajor;

    const matchesMembershipEligibility =
      event.eligibility ===
        EventEligibility.ALL_STUDENTS ||
      isMember;

    const registration =
      await tx.eventRegistration.findUnique({
        where: {
          eventId_accountId: {
            eventId: event.id,
            accountId,
          },
        },

        select: {
          id: true,
          generation: true,
          participationType: true,
          status: true,
          paymentStatus: true,
          quotedTier: true,
          amountDue: true,
          currency: true,
          registeredRevision: true,
          registeredAt: true,
          confirmedAt: true,
          cancelledAt: true,
          paymentDeadlineAt: true,
          organizerClubIds: true,
          eligibilitySnapshot: true,
          endReason: true,
        },
      });

    const hasLiveRegistration =
      registration !== null &&
      (
        registration.status ===
          EventRegistrationStatus.CONFIRMED ||
        registration.status ===
          EventRegistrationStatus.PENDING_PAYMENT
      );

    const persistedOrganizer =
  registration !== null &&
  registration.status ===
    EventRegistrationStatus.CONFIRMED &&
  registration.participationType ===
    EventParticipationType.ORGANIZER;

const isOrganizer = persistedOrganizer;

const storedOrganizerSnapshot =
  isOrganizer &&
  registration?.eligibilitySnapshot !== null &&
  typeof registration?.eligibilitySnapshot === 'object' &&
  !Array.isArray(registration.eligibilitySnapshot)
    ? registration.eligibilitySnapshot
    : null;

const readStringArray = (
  value: unknown,
): string[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === 'string',
      )
    : [];

const organizerClubIds = isOrganizer
  ? readStringArray(registration?.organizerClubIds)
  : [];

const organizerAppointmentIds =
  readStringArray(
    storedOrganizerSnapshot?.organizerAppointmentIds,
  );

const organizerMembershipIds =
  readStringArray(
    storedOrganizerSnapshot?.organizerMembershipIds,
  );

    const reasons: string[] = [];

    if (!isOrganizer) {
      if (!matchesAcademicEligibility) {
        reasons.push('ACADEMIC_RESTRICTION');
      }

      if (!matchesMembershipEligibility) {
        reasons.push('MEMBERSHIP_REQUIRED');
      }
    }

    const eligible = reasons.length === 0;

    const tier = !eligible
      ? null
      : isOrganizer
        ? EventRegistrationTier.ORGANIZER
        : isMember
          ? EventRegistrationTier.MEMBER
          : EventRegistrationTier.NON_MEMBER;

    const amount = !eligible
      ? null
      : isOrganizer || event.isFree
        ? '0.00'
        : isMember
          ? event.memberFee.toFixed(2)
          : event.nonMemberFee.toFixed(2);

    if (
      !availability.allowed &&
      availability.reason
    ) {
      reasons.push(availability.reason);
    }

    if (isOrganizer) {
      reasons.push('ORGANIZER_PARTICIPATION');
    }

    const canRegister =
      eligible &&
      availability.allowed &&
      !hasLiveRegistration &&
      !isOrganizer;

    const eligibilitySnapshot = {
      evaluatedAt: now.toISOString(),

      eventRevision: event.revision,

      eligibility: event.eligibility,

      facultyId: student.major.facultyId,

      majorId: student.majorId,

      matchesAcademicEligibility,

      matchesMembershipEligibility,

      participatingClubIds,

      qualifyingClubIds,

     organizerClubIds,

organizerAppointmentIds,

organizerMembershipIds,

      qualifyingMemberships:
        qualifyingMemberships.map(
          (membership) => ({
            membershipId: membership.id,

            clubId: membership.clubId,

            activatedAt:
              membership.activatedAt.toISOString(),

            expiresAt:
              membership.expiresAt.toISOString(),
          }),
        ),

      tier,

      amount,

      currency: event.currency,
    };

    return {
      eventId: event.id,

      eligible,

      reasons,

      isMember,

      isOrganizer,

      tier,

      amount,

      currency: event.currency,

      registrationState,

      canRegister,

      availability: availabilityView,

     ownRegistration: registration
  ? {
      id: registration.id,
      generation: registration.generation,
      participationType: registration.participationType,
      status: registration.status,
      paymentStatus: registration.paymentStatus,
      quotedTier: registration.quotedTier,
      amountDue: registration.amountDue.toFixed(2),
      currency: registration.currency,
      registeredRevision: registration.registeredRevision,
      registeredAt: registration.registeredAt,
      confirmedAt: registration.confirmedAt,
      cancelledAt: registration.cancelledAt,
      paymentDeadlineAt: registration.paymentDeadlineAt,
      organizerClubIds: registration.organizerClubIds,
      endReason: registration.endReason,
    }
  : null,

      eligibilitySnapshot,

      registeredRevision: event.revision,
    };
  }
}