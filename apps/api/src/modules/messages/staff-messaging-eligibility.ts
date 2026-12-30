import type { Prisma } from '../../generated/prisma/client';

import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';

export function participatingStudentWhere(
  clubId: string,
  now: Date = new Date(),
): Prisma.AccountWhereInput {
  const today = getLocalBoardDate(now);

  return {
    role: 'STUDENT',

    status: 'ACTIVE',

    OR: [
      {
        universityStudent: {
          is: {
            memberships: {
              some: {
                clubId,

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
                clubId,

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
                  clubId,
                },
                {
                  collaborators: {
                    some: {
                      clubId,
                      status: 'ACCEPTED',
                    },
                  },
                },
              ],
            },
          },
        },
      },
    ],
  };
}