import {
  ForbiddenException,
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  participatingStudentWhere,
} from './staff-messaging-eligibility';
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
  limit: number = 50,
  cursor?: string,
) {
    if (
  !Number.isInteger(limit) ||
  limit < 1 ||
  limit > 100
) {
  throw new BadRequestException(
    'Invalid recipient page size.',
  );
}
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

      const {
  candidates,
  hasMore,
  nextCursor,
} = await this.findCandidates(
  tx,
  accountId,
  scope,
  search,
  limit,
  cursor,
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
        await this.authorization.assertRecipientAccessForAuthorizedSender(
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
        hasMore,
        nextCursor,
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
  search: string | undefined,
  limit: number,
  cursor?: string,
): Promise<{
  candidates: RecipientCandidate[];
  hasMore: boolean;
  nextCursor: string | null;
}> {
    const term = search?.trim() ?? '';

    const now = new Date();

    const candidates: RecipientCandidate[] = [];

    const where: Prisma.AccountWhereInput = {
      id: {
        not: accountId,
      },
      status: 'ACTIVE',
    };

   if (scope.context === 'CLUB_ADMIN') {
  const clubId = scope.clubId!;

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
              id: clubId,
              status: 'ACTIVE',
            },
          },
        },
      },
    },

    participatingStudentWhere(clubId, now),

    {
      role: 'STUDENT',

      clubAdminAssignments: {
        some: {
          clubId,
          revokedAt: null,
        },
      },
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
if (term) {
  const searchConditions: Prisma.AccountWhereInput[] = [
    {
      universityStudent: {
        is: {
          fullName: {
            contains: term,
            mode: 'insensitive',
          },
        },
      },
    },
    {
      supervisorProfile: {
        is: {
          fullName: {
            contains: term,
            mode: 'insensitive',
          },
        },
      },
    },
    {
      clubAdminAssignments: {
        some: {
          revokedAt: null,

          club: {
            status: 'ACTIVE',

            name: {
              contains: term,
              mode: 'insensitive',
            },
          },
        },
      },
    },
  ];

  if ('deanship'.includes(term.toLowerCase())) {
    searchConditions.push({
      role: 'DEANSHIP',
    });
  }

  if ('staff member'.includes(term.toLowerCase())) {
    searchConditions.push({
      role: {
        in: ['STUDENT', 'SUPERVISOR'],
      },

      universityStudent: {
        is: null,
      },

      supervisorProfile: {
        is: null,
      },
    });
  }

  where.AND = [
    {
      OR: searchConditions,
    },
  ];
}if (cursor) {
  where.id = {
    not: accountId,
    gt: cursor,
  };
}
    const accounts = await tx.account.findMany({
      where,
      orderBy: {
    id: 'asc',
    },

    take: limit + 1,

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
    const hasMore = accounts.length > limit;

const pageAccounts = accounts.slice(0, limit);

const nextCursor = hasMore
  ? pageAccounts[pageAccounts.length - 1].id
  : null;

    for (const account of pageAccounts) {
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

    return {
  candidates,
  hasMore,
  nextCursor,
};
  }
}