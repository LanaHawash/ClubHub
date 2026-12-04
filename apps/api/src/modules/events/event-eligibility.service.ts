import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  EventCollaborationStatus,
  EventEligibility,
  EventStatus,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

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
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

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
      const registrationState =
  getEventRegistrationState(
    event,

    now,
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

          tier: null,

          amount: null,

          currency: 'ILS',

          registrationState,

canRegister: false,
        };
      }

      const student =
        account.universityStudent;

      const participatingClubIds = [
        event.clubId,

        ...event.collaborators
          .filter(
            item =>
              item.acceptedRevision ===
              event.revision,
          )
          .map(
            item => item.clubId,
          ),
      ];

      const activeMembership =
        await tx.membership.findFirst({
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
          },
        });

      const isMember =
        activeMembership !== null;

      const facultyRestricted =
        event.eligibleFaculties.length > 0;

      const majorRestricted =
        event.eligibleMajors.length > 0;

      const matchesFaculty =
        event.eligibleFaculties.some(
          item =>
            item.facultyId ===
            student.major.facultyId,
        );

      const matchesMajor =
        event.eligibleMajors.some(
          item =>
            item.majorId ===
            student.majorId,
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

      const reasons: string[] = [];

      if (!matchesAcademicEligibility) {
        reasons.push(
          'ACADEMIC_RESTRICTION',
        );
      }

      if (!matchesMembershipEligibility) {
        reasons.push(
          'MEMBERSHIP_REQUIRED',
        );
      }

      const eligible =
        reasons.length === 0;

      const tier = eligible
        ? isMember
          ? 'MEMBER'
          : 'NON_MEMBER'
        : null;

      const amount = !eligible
        ? null
        : event.isFree
          ? '0.00'
          : isMember
            ? event.memberFee.toFixed(2)
            : event.nonMemberFee.toFixed(2);

      return {
        eventId: event.id,

        eligible,

        reasons,

        isMember,

        tier,

        amount,

        currency: event.currency,

       registrationState,

canRegister: false,
      };
    });
  }
}