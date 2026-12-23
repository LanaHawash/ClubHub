import { Injectable } from '@nestjs/common';

import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  ClubEligibilityService,
} from '../../modules/clubs/club-eligibility.service';

import type {
  ReminderProducer,
  ReminderExecutionContext,
} from './reminder-producer';

import {
  REMINDER_DAY_MS,
  isEffectiveReminderDue,
  isUpcomingReminderDue,
} from './reminder-timing';

import {
  lockMembershipClub,
  lockMembershipSettings,
  lockMembershipRegistrationWindow,
  lockStudentClubMembership,
  getMembershipTransactionTime,
} from '../membership/membership-lock';

import {
  resolveMembershipExpiryReminder,
} from './membership-reminder-timing';

import {
  isMembershipExpiryReminderRelevant,
  resolveMembershipRenewalEligibility,
  isRenewalOpeningReminderRelevant,
} from './membership-reminder-eligibility';

import {
  resolveMembershipReminderRegistration,
} from './membership-reminder-registration';

import {
  notifyMembershipExpiryReminder,
  notifyMembershipRenewalAvailable,
  notifyMembershipRenewalClosing,
} from './membership-notifications';

import {
  Logger,
} from '@nestjs/common';

import type {
  PrismaService,
} from '../prisma/prisma.service';

import {
  reconcileStudentClubApplications,
} from '../membership/membership-lifecycle';

@Injectable()
export class MembershipReminderProducer
  implements ReminderProducer
{
  readonly name = 'membership-reminders';

  private readonly logger =
  new Logger(MembershipReminderProducer.name);

private readonly batchSize = 100;

  constructor(
    private readonly eligibilityService:
      ClubEligibilityService,
  ) {}

  async processBatches(
  prisma: PrismaService,
  context: ReminderExecutionContext,
): Promise<void> {
  const upcomingLimit = new Date(
    context.now.getTime() +
      7 * REMINDER_DAY_MS,
  );

  let cursor: string | undefined;

  const processed = new Set<string>();

  let failures = 0;

  while (true) {
    const candidates =
      await prisma.membership.findMany({
        where: {
          activatedAt: {
            lte: context.now,
          },

          OR: [
            {
              expiresAt: {
                gte: context.activationWatermark,
                lte: upcomingLimit,
              },
            },

         {
  expiresAt: {
    lte: context.now,
  },

  club: {
    status: 'ACTIVE',

    OR: [
      {
        membershipSettings: {
          is: {
            registrationMode: 'WINDOWED',
          },
        },

        registrationWindows: {
          some: {
            opensAt: {
              lte: context.now,
            },

            closesAt: {
              gt: context.now,
            },

            closedAt: null,
            canceledAt: null,
          },
        },
      },

      {
        membershipSettings: {
          is: {
            registrationMode: 'ALWAYS_OPEN',

            registrationModeEffectiveAt: {
              gte: context.activationWatermark,
              lte: context.now,
            },
          },
        },
      },
    ],
  },
},
          ],
        },

        select: {
          id: true,
          clubId: true,
          studentId: true,
        },

        orderBy: {
          id: 'asc',
        },

        take: this.batchSize,

        ...(cursor
          ? {
              cursor: {
                id: cursor,
              },

              skip: 1,
            }
          : {}),
      });

    if (candidates.length === 0) {
      break;
    }

    for (const candidate of candidates) {
      const key =
        `${candidate.clubId}:${candidate.studentId}`;

      if (processed.has(key)) {
        continue;
      }

      processed.add(key);

      try {
        await reconcileStudentClubApplications(
          prisma,
          candidate.studentId,
          candidate.clubId,
        );

        await prisma.$transaction(
          async (tx) => {
            await lockMembershipClub(
              tx,
              candidate.clubId,
            );

            const settings =
              await tx.clubMembershipSettings.findUnique({
                where: {
                  clubId: candidate.clubId,
                },

                select: {
                  clubId: true,
                },
              });

            if (settings) {
              await lockMembershipSettings(
                tx,
                candidate.clubId,
              );
            }

            const now =
              await getMembershipTransactionTime(tx);

            const registration =
              await resolveMembershipReminderRegistration(
                tx,
                candidate.clubId,
                now,
              );

            if (
              registration.registrationMode ===
                'WINDOWED' &&
              registration.opening
            ) {
              await lockMembershipRegistrationWindow(
                tx,
                candidate.clubId,
                registration.opening.sourceId,
              );
            }

            await lockStudentClubMembership(
              tx,
              candidate.clubId,
              candidate.studentId,
            );

            await this.processStudentClub(
              tx,
              context,
              candidate.clubId,
              candidate.studentId,
            );
          },
        );
      } catch (error) {
        failures += 1;

        this.logger.error(
          `Membership reminder processing failed for ${key}.`,
          error instanceof Error
            ? error.stack
            : String(error),
        );
      }
    }

    cursor =
      candidates[candidates.length - 1].id;

    if (candidates.length < this.batchSize) {
      break;
    }
  }

  if (failures > 0) {
    throw new Error(
      `${failures} membership reminder candidates failed.`,
    );
  }
}

  async process(
    tx: Prisma.TransactionClient,
    context: ReminderExecutionContext,
  ): Promise<void> {
    const upcomingLimit = new Date(
      context.now.getTime() +
        7 * REMINDER_DAY_MS,
    );

    const expiryCandidates =
      await tx.membership.findMany({
        where: {
          activatedAt: {
            lte: context.now,
          },

          expiresAt: {
            gte: context.activationWatermark,
            lte: upcomingLimit,
          },
        },

        select: {
          clubId: true,
          studentId: true,
        },

        distinct: [
          'clubId',
          'studentId',
        ],
      });

    const registrationCandidates =
      await tx.clubRegistrationWindow.findMany({
        where: {
          opensAt: {
            lte: context.now,
          },

          closesAt: {
            gt: context.now,
          },

          closedAt: null,

          canceledAt: null,
        },

        select: {
          clubId: true,
        },

        distinct: ['clubId'],
      });

   const alwaysOpenCandidates =
  await tx.clubMembershipSettings.findMany({
    where: {
      registrationMode: 'ALWAYS_OPEN',

      registrationModeEffectiveAt: {
        gte: context.activationWatermark,
        lte: context.now,
      },

      club: {
        status: 'ACTIVE',
      },
    },

    select: {
      clubId: true,
    },
  });

const registrationClubIds = [
  ...new Set([
    ...registrationCandidates.map(
      (candidate) => candidate.clubId,
    ),

    ...alwaysOpenCandidates.map(
      (candidate) => candidate.clubId,
    ),
  ]),
];

    const renewalCandidates =
      registrationClubIds.length === 0
        ? []
        : await tx.membership.findMany({
            where: {
              clubId: {
                in: registrationClubIds,
              },

              expiresAt: {
                lte: context.now,
              },
            },

            select: {
              clubId: true,
              studentId: true,
            },

            distinct: [
              'clubId',
              'studentId',
            ],
          });

    const candidates = new Map<
      string,
      Set<string>
    >();

    for (const candidate of [
      ...expiryCandidates,
      ...renewalCandidates,
    ]) {
      let students = candidates.get(
        candidate.clubId,
      );

      if (!students) {
        students = new Set<string>();

        candidates.set(
          candidate.clubId,
          students,
        );
      }

      students.add(candidate.studentId);
    }

    const clubIds = [
      ...candidates.keys(),
    ].sort();

    for (const clubId of clubIds) {
      await lockMembershipClub(
        tx,
        clubId,
      );

      const settings =
        await tx.clubMembershipSettings.findUnique({
          where: {
            clubId,
          },

          select: {
            clubId: true,
          },
        });

      if (settings) {
        await lockMembershipSettings(
          tx,
          clubId,
        );
      }

      const clubTime =
        await getMembershipTransactionTime(tx);

      const initialRegistration =
        await resolveMembershipReminderRegistration(
          tx,
          clubId,
          clubTime,
        );

      if (
        initialRegistration.registrationMode ===
          'WINDOWED' &&
        initialRegistration.opening
      ) {
        await lockMembershipRegistrationWindow(
          tx,
          clubId,
          initialRegistration.opening.sourceId,
        );
      }

      const studentIds = [
        ...(candidates.get(clubId) ?? []),
      ].sort();

      for (const studentId of studentIds) {
        await lockStudentClubMembership(
          tx,
          clubId,
          studentId,
        );

        await this.processStudentClub(
          tx,
          context,
          clubId,
          studentId,
        );
      }
    }
  }

  private async processStudentClub(
    tx: Prisma.TransactionClient,
    context: ReminderExecutionContext,
    clubId: string,
    studentId: string,
  ): Promise<void> {
    const now =
      await getMembershipTransactionTime(tx);

    const memberships =
      await tx.membership.findMany({
        where: {
          clubId,
          studentId,
        },

        orderBy: [
          {
            expiresAt: 'desc',
          },
          {
            id: 'asc',
          },
        ],
      });

    if (memberships.length === 0) {
      return;
    }

    const registration =
      await resolveMembershipReminderRegistration(
        tx,
        clubId,
        now,
      );

    const canRenew =
      await resolveMembershipRenewalEligibility(
        tx,
        this.eligibilityService,
        {
          studentId,
          clubId,
          now,

          registrationAvailable:
            registration.registrationAvailable,
        },
      );

    for (const membership of memberships) {
      const milestone =
        resolveMembershipExpiryReminder({
          now,

          activationWatermark:
            context.activationWatermark,

          expiresAt:
            membership.expiresAt,
        });

      if (!milestone) {
        continue;
      }

      const relevant =
        isMembershipExpiryReminderRelevant(
          membership,
          memberships,
          now,
        );

      if (!relevant) {
        continue;
      }

     const renewalAvailableAtExpiry =
  milestone === 'EXPIRED' &&
  canRenew &&
  registration.opening !== null &&
  registration.opening.effectiveAt.getTime() <=
    membership.expiresAt.getTime();

await notifyMembershipExpiryReminder(
  tx,
  membership,
  milestone,
  now,
  renewalAvailableAtExpiry,
);
    }

    if (!canRenew) {
      return;
    }

    const latestExpiredMembership =
      memberships.find(
        (membership) =>
          membership.expiresAt <= now,
      );

    if (!latestExpiredMembership) {
      return;
    }

const opening = registration.opening;

if (
  opening &&
  isEffectiveReminderDue({
    now,
    activationWatermark: context.activationWatermark,
    effectiveAt: opening.effectiveAt,
  }) &&
  isRenewalOpeningReminderRelevant({
    memberships,
    openingAt: opening.effectiveAt,
    now,
  })
) {
  await notifyMembershipRenewalAvailable(
    tx,
    latestExpiredMembership,
    opening,
    now,
  );
}

    if (
      registration.registrationMode ===
        'WINDOWED' &&
      opening &&
      registration.closingAt &&
      isUpcomingReminderDue({
        now,

        activationWatermark:
          context.activationWatermark,

        deadline:
          registration.closingAt,

        leadTimeMs:
          REMINDER_DAY_MS,
      })
    ) {
      await notifyMembershipRenewalClosing(
        tx,
        latestExpiredMembership,
        {
          id: opening.sourceId,

          closesAt:
            registration.closingAt,
        },
        now,
      );
    }
  }
}