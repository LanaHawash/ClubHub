import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

export type ClubGroupContext =
  | 'STUDENT'
  | 'CLUB_ADMIN';

export interface ClubGroupMembershipPeriod {
  activatedAt: Date;
  expiresAt: Date;
}

export interface AuthorizedClubGroupAccess {
  accountId: string;
  clubId: string;
  context: ClubGroupContext;
  membershipPeriods: ClubGroupMembershipPeriod[];
}

@Injectable()
export class ClubGroupMessagingAuthorizationService {
  constructor(
    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  async assertAccess(
    tx: Prisma.TransactionClient,
    accountId: string,
    clubId: string,
    context: ClubGroupContext,
    now: Date = new Date(),
  ): Promise<AuthorizedClubGroupAccess> {
    const account = await tx.account.findUnique({
      where: {
        id: accountId,
      },

      select: {
        id: true,
        role: true,
        status: true,
        universityStudentId: true,
      },
    });

    if (
      !account ||
      account.status !== 'ACTIVE' ||
      account.role !== 'STUDENT'
    ) {
      throw new ForbiddenException(
        'Group messaging access is not authorized.',
      );
    }

    const club = await tx.club.findFirst({
      where: {
        id: clubId,
        status: 'ACTIVE',
      },

      select: {
        id: true,
      },
    });

    if (!club) {
      throw new ForbiddenException(
        'Group messaging is not available for this club.',
      );
    }

    if (context === 'CLUB_ADMIN') {
      await this.clubAdminAssignments.assertCanManageClub(
        clubId,
        accountId,
        tx,
      );

      return {
        accountId: account.id,
        clubId: club.id,
        context,
        membershipPeriods: [],
      };
    }

    if (
      context !== 'STUDENT' ||
      !account.universityStudentId
    ) {
      throw new ForbiddenException(
        'Group messaging access is not authorized.',
      );
    }

    const membershipPeriods =
      await tx.membership.findMany({
        where: {
          studentId: account.universityStudentId,
          clubId,

          activatedAt: {
            lte: now,
          },
        },

        select: {
          activatedAt: true,
          expiresAt: true,
        },

        orderBy: {
          activatedAt: 'asc',
        },
      });

    const hasActiveMembership =
      membershipPeriods.some(
        (period) =>
          period.activatedAt.getTime() <=
            now.getTime() &&
          period.expiresAt.getTime() >
            now.getTime(),
      );

    if (!hasActiveMembership) {
      throw new ForbiddenException(
        'An active club membership is required.',
      );
    }

    return {
      accountId: account.id,
      clubId: club.id,
      context,
      membershipPeriods,
    };
  }

  assertCanSend(
    access: AuthorizedClubGroupAccess,
    mode: 'EVERYONE' | 'ADMINS_ONLY',
  ): void {
    if (access.context === 'CLUB_ADMIN') {
      return;
    }

    if (mode !== 'EVERYONE') {
      throw new ForbiddenException(
        'Only club administrators can send messages.',
      );
    }
  }

  assertCanChangeMode(
    access: AuthorizedClubGroupAccess,
  ): void {
    if (access.context !== 'CLUB_ADMIN') {
      throw new ForbiddenException(
        'Only club administrators can change messaging mode.',
      );
    }
  }

  buildHistoryFilter(
    access: AuthorizedClubGroupAccess,
  ): Prisma.ClubGroupMessageWhereInput {
    if (access.context === 'CLUB_ADMIN') {
      return {};
    }

    return {
      OR: access.membershipPeriods.map(
        (period) => ({
          createdAt: {
            gte: period.activatedAt,
            lt: period.expiresAt,
          },
        }),
      ),
    };
  }
}