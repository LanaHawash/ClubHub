import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
} from '../../generated/prisma/client';
import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  ClubAdminAssignmentsService,
} from './club-admin-assignments.service';

type MembershipStatus =
  | 'ACTIVE'
  | 'UPCOMING'
  | 'EXPIRED';

function resolveMembershipStatus(
  activatedAt: Date,

  expiresAt: Date,

  now: Date,
): MembershipStatus {
  if (activatedAt > now) {
    return 'UPCOMING';
  }

  if (expiresAt <= now) {
    return 'EXPIRED';
  }

  return 'ACTIVE';
}

const statusPriority: Record<
  MembershipStatus,
  number
> = {
  ACTIVE: 0,

  UPCOMING: 1,

  EXPIRED: 2,
};

@Injectable()
export class ClubMembersService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly adminAssignmentsService:
      ClubAdminAssignmentsService,
  ) {}
  private async assertCanViewMembers(
    clubId: string,
    accountId: string,
  ) {
    const account =
      await this.prisma.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,

          status: true,

          supervisorProfile: {
            select: {
              id: true,
            },
          },
        },
      });

    if (
      !account ||
      account.status !== AccountStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'Your account cannot access club members.',
      );
    }

    if (account.role === AccountRole.STUDENT) {
      await this.adminAssignmentsService.assertCanManageClub(
        clubId,
        accountId,
      );

      return;
    }

    if (account.role === AccountRole.DEANSHIP) {
      const club =
        await this.prisma.club.findUnique({
          where: {
            id: clubId,
          },

          select: {
            id: true,
          },
        });

      if (!club) {
        throw new NotFoundException(
          'Club not found.',
        );
      }

      return;
    }

    if (
      account.role === AccountRole.SUPERVISOR &&
      account.supervisorProfile
    ) {
      const club =
        await this.prisma.club.findFirst({
          where: {
            id: clubId,

            supervisorId:
              account.supervisorProfile.id,
          },

          select: {
            id: true,
          },
        });

      if (!club) {
        throw new ForbiddenException(
          'You do not supervise this club.',
        );
      }

      return;
    }

    throw new ForbiddenException(
      'You do not have permission to view club members.',
    );
  }
  async getClubMembers(
    clubId: string,

    administratorAccountId: string,
  ) {
    /*
     * A student account must have an effective
     * administrator assignment for this club.
     */
    await this.assertCanViewMembers(
      clubId,

      administratorAccountId,
    );

    const clock =
      await this.prisma.$queryRaw<
        { now: Date }[]
      >`
        SELECT clock_timestamp() AS now
      `;

    const now = clock[0].now;

    /*
     * Query students instead of individual memberships.
     *
     * This ensures that one student appears only once,
     * even when multiple membership periods exist.
     */
    const students =
      await this.prisma.universityStudent.findMany({
        where: {
          memberships: {
            some: {
              clubId,
            },
          },
        },

        select: {
          id: true,

          universityId: true,

          fullName: true,

          email: true,

          account: {
            select: {
              profilePhotoUrl: true,
            },
          },

          major: {
            select: {
              id: true,

              name: true,

              faculty: {
                select: {
                  id: true,

                  name: true,
                },
              },
            },
          },

          memberships: {
            where: {
              clubId,
            },

            select: {
              id: true,

              membershipNumber: true,

              activatedAt: true,

              expiresAt: true,

              confirmedPaymentAt: true,
            },

            orderBy: [
              {
                activatedAt: 'desc',
              },

              {
                id: 'asc',
              },
            ],
          },
        },

        orderBy: [
          {
            fullName: 'asc',
          },

          {
            id: 'asc',
          },
        ],
      });

    const members = students.map(student => {
      const membershipHistory =
        student.memberships.map(membership => ({
          ...membership,

          status: resolveMembershipStatus(
            membership.activatedAt,

            membership.expiresAt,

            now,
          ),
        }));

      /*
       * Select the most relevant membership period.
       *
       * Active coverage takes priority.
       * Otherwise, select the nearest upcoming period.
       * Otherwise, select the most recently expired period.
       */
      const orderedMemberships =
        [...membershipHistory].sort((a, b) => {
          const priorityDifference =
            statusPriority[a.status] -
            statusPriority[b.status];

          if (priorityDifference !== 0) {
            return priorityDifference;
          }

          if (a.status === 'UPCOMING') {
            return (
              a.activatedAt.getTime() -
              b.activatedAt.getTime()
            );
          }

          return (
            b.expiresAt.getTime() -
            a.expiresAt.getTime()
          );
        });

      const selectedMembership =
        orderedMemberships[0];

      const firstMembershipAt =
        new Date(
          Math.min(
            ...membershipHistory.map(
              membership =>
                membership.activatedAt.getTime(),
            ),
          ),
        );

      return {
        studentId: student.id,

        universityId: student.universityId,

        fullName: student.fullName,

        email: student.email,

        profilePhotoUrl:
          student.account?.profilePhotoUrl ?? null,

        major: student.major,

        status: selectedMembership.status,

        firstMembershipAt,

        membership: selectedMembership,

        membershipHistory,
      };
    });

    /*
     * Count unique students, not membership periods.
     */
    const stats = {
      totalMembers: members.length,

      activeMembers: members.filter(
        member => member.status === 'ACTIVE',
      ).length,

      upcomingMembers: members.filter(
        member => member.status === 'UPCOMING',
      ).length,

      expiredMembers: members.filter(
        member => member.status === 'EXPIRED',
      ).length,
    };

    /*
     * Recheck authorization before releasing
     * personal membership information.
     */
    await this.assertCanViewMembers(
      clubId,

      administratorAccountId,
    );

    return {
      clubId,

      checkedAt: now,

      stats,

      members,
    };
  }
}