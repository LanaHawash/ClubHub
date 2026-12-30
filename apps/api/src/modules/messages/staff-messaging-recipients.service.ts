import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';
import {
  StaffMessagingAuthorizationService,
  StaffMessagingScope,
} from './staff-messaging-authorization.service';

export interface RecipientCandidate {
  accountId: string;
  displayName: string;
  scope: StaffMessagingScope;
  clubName: string | null;
}

@Injectable()
export class StaffMessagingRecipientsService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly authorization:
      StaffMessagingAuthorizationService,
  ) {}

  async listRecipients(
    accountId: string,
    scope: StaffMessagingScope,
    search?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorization.assertContextAccess(
        tx,
        accountId,
        scope,
      );

      if (scope.context === 'STUDENT') {
        throw new ForbiddenException(
          'Students cannot initiate staff conversations.',
        );
      }

      const candidates =
        await this.findCandidates(
          tx,
          accountId,
          scope,
          search,
        );

      const recipients: RecipientCandidate[] = [];

      const seen = new Set<string>();

      for (const candidate of candidates) {
        const key = [
          candidate.accountId,
          candidate.scope.context,
          candidate.scope.clubId ?? '',
        ].join(':');

        if (seen.has(key)) {
          continue;
        }

        try {
          await this.authorization.assertStaffRecipientAccess(
            tx,
            accountId,
            scope,
            candidate.accountId,
            candidate.scope,
          );

          seen.add(key);

          recipients.push(candidate);
        } catch (error) {
          if (error instanceof ForbiddenException) {
            continue;
          }

          throw error;
        }
      }

      return {
        items: recipients.sort(
          (a, b) =>
            a.displayName.localeCompare(
              b.displayName,
            ) ||
            a.scope.context.localeCompare(
              b.scope.context,
            ) ||
            a.accountId.localeCompare(
              b.accountId,
            ),
        ),
      };
    }, {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  private async findCandidates(
    tx: Prisma.TransactionClient,
    accountId: string,
    scope: StaffMessagingScope,
    search?: string,
  ): Promise<RecipientCandidate[]> {
    const term = search?.trim() ?? '';

    const now = new Date();

    const today = getLocalBoardDate(now);

    const candidates: RecipientCandidate[] = [];

    const where: Prisma.AccountWhereInput = {
      id: {
        not: accountId,
      },
      status: 'ACTIVE',
    };

    if (scope.context === 'CLUB_ADMIN') {
      where.OR = [
        {
          role: 'DEANSHIP',
        },
        {
          role: 'SUPERVISOR',
          supervisorProfile: {
            is: {
              clubs: {
                some: {
                  id: scope.clubId,
                  status: 'ACTIVE',
                },
              },
            },
          },
        },
        {
          role: 'STUDENT',
          OR: [
           {
  universityStudent: {
    is: {
      memberships: {
        some: {
          clubId: scope.clubId,
          activatedAt: {
            lte: now,
          },
          expiresAt: {
            gt: now,
          },
        },
      },
    },
  },
},
{
  universityStudent: {
    is: {
      boardAppointments: {
        some: {
          clubId: scope.clubId,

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
        },
      },
    },
  },
},
           {
  eventRegistrations: {
    some: {
      status: 'CONFIRMED',

      event: {
        OR: [
          {
            clubId: scope.clubId,
          },
          {
            collaborators: {
              some: {
                clubId: scope.clubId,
                status: 'ACCEPTED',
              },
            },
          },
        ],
      },
    },
  },
},
            {
              clubAdminAssignments: {
                some: {
                  clubId: scope.clubId,
                  revokedAt: null,
                },
              },
            },
          ],
        },
      ];
    }

    if (scope.context === 'SUPERVISOR') {
      where.OR = [
        {
          role: 'DEANSHIP',
        },
        {
          role: 'STUDENT',
          clubAdminAssignments: {
            some: {
              revokedAt: null,
              club: {
                status: 'ACTIVE',
                supervisor: {
                  is: {
                    accountId,
                  },
                },
              },
            },
          },
        },
      ];
    }

    if (scope.context === 'DEANSHIP') {
      where.role = {
        in: [
          'STUDENT',
          'SUPERVISOR',
          'DEANSHIP',
        ],
      };
    }

    const accounts = await tx.account.findMany({
      where,

      select: {
        id: true,
        role: true,

        universityStudent: {
          select: {
            fullName: true,
          },
        },

        supervisorProfile: {
          select: {
            fullName: true,
          },
        },

        clubAdminAssignments: {
          where: {
            revokedAt: null,
            club: {
              status: 'ACTIVE',
            },
          },
          select: {
            clubId: true,
            club: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    for (const account of accounts) {
      const displayName =
        account.universityStudent?.fullName ??
        account.supervisorProfile?.fullName ??
        (
          account.role === 'DEANSHIP'
            ? 'Deanship'
            : 'Staff member'
        );

      const matches = (clubName?: string) =>
        !term ||
        displayName
          .toLowerCase()
          .includes(term.toLowerCase()) ||
        (
          clubName
            ?.toLowerCase()
            .includes(term.toLowerCase()) ??
          false
        );

      if (
        account.role === 'STUDENT' &&
        matches()
      ) {
        candidates.push({
          accountId: account.id,
          displayName,
          scope: {
            context: 'STUDENT',
          },
          clubName: null,
        });
      }

      if (
        account.role === 'SUPERVISOR' &&
        matches()
      ) {
        candidates.push({
          accountId: account.id,
          displayName,
          scope: {
            context: 'SUPERVISOR',
          },
          clubName: null,
        });
      }

      if (
        account.role === 'DEANSHIP' &&
        matches()
      ) {
        candidates.push({
          accountId: account.id,
          displayName,
          scope: {
            context: 'DEANSHIP',
          },
          clubName: null,
        });
      }

      if (account.role === 'STUDENT') {
        for (
          const assignment of
          account.clubAdminAssignments
        ) {
          if (!matches(assignment.club.name)) {
            continue;
          }

          candidates.push({
            accountId: account.id,
            displayName,
            scope: {
              context: 'CLUB_ADMIN',
              clubId: assignment.clubId,
            },
            clubName: assignment.club.name,
          });
        }
      }
    }

    return candidates;
  }
}