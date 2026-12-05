import {
  ConflictException,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  EventReviewerType,
  Prisma,
} from '../../generated/prisma/client';

export type RequiredEventReviewer = {
  reviewerKey: string;

  reviewerType: EventReviewerType;

  supervisorId: string | null;

  reviewerAccountId: string | null;

  coveredClubIds: string[];
};

export async function resolveRequiredEventReviewers(
  tx: Prisma.TransactionClient,

  participatingClubIds: string[],
): Promise<RequiredEventReviewer[]> {
  const clubIds = [
    ...new Set(participatingClubIds),
  ].sort();

  if (clubIds.length === 0) {
    throw new ConflictException({
      code: 'EVENT_ORGANIZER_REQUIRED',

      message:
        'An event must have a primary organizer.',
    });
  }

  // Lock participating clubs in consistent order.
  // This protects the supervisor mapping and club
  // status while the approval round is created.

  for (const clubId of clubIds) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "Club"
      WHERE "id" = ${clubId}::uuid
      FOR UPDATE
    `;
  }

  let clubs = await tx.club.findMany({
    where: {
      id: {
        in: clubIds,
      },
    },

    select: {
      id: true,

      name: true,

      status: true,

      supervisor: {
        select: {
          id: true,

          account: {
            select: {
              id: true,

              role: true,

              status: true,
            },
          },
        },
      },
    },
  });

  if (clubs.length !== clubIds.length) {
    throw new ConflictException({
      code: 'EVENT_PARTICIPATING_CLUB_NOT_FOUND',

      message:
        'One or more participating clubs no longer exist.',
    });
  }
const supervisorAccountIds = [
  ...new Set(
    clubs.flatMap(club =>
      club.supervisor
        ? [club.supervisor.account.id]
        : [],
    ),
  ),
].sort();

for (const accountId of supervisorAccountIds) {
  await tx.$queryRaw`
    SELECT "id"
    FROM "Account"
    WHERE "id" = ${accountId}::uuid
    FOR UPDATE
  `;
}

// Read account status again after acquiring locks.

clubs = await tx.club.findMany({
  where: {
    id: {
      in: clubIds,
    },
  },

  select: {
    id: true,

    name: true,

    status: true,

    supervisor: {
      select: {
        id: true,

        account: {
          select: {
            id: true,

            role: true,

            status: true,
          },
        },
      },
    },
  },
});
  const supervisors =
    new Map<string, RequiredEventReviewer>();

  for (const club of clubs) {
    if (club.status !== 'ACTIVE') {
      throw new ConflictException({
        code: 'EVENT_PARTICIPATING_CLUB_ARCHIVED',

        message:
          `${club.name} is not an active club.`,

        clubId: club.id,
      });
    }

    const supervisor =
      club.supervisor;

    if (
      !supervisor ||

      supervisor.account.role !==
        AccountRole.SUPERVISOR ||

      supervisor.account.status !==
        AccountStatus.ACTIVE
    ) {
      throw new ConflictException({
        code: 'SUPERVISOR_REQUIRED',

        message:
          `${club.name} must have an active assigned supervisor.`,

        clubId: club.id,
      });
    }

    const existing =
      supervisors.get(supervisor.id);

    if (existing) {
      existing.coveredClubIds.push(
        club.id,
      );

      continue;
    }

    supervisors.set(
      supervisor.id,

      {
        reviewerKey:
          `SUPERVISOR:${supervisor.id}`,

        reviewerType:
          EventReviewerType.SUPERVISOR,

        supervisorId:
          supervisor.id,

        reviewerAccountId:
          supervisor.account.id,

        coveredClubIds: [
          club.id,
        ],
      },
    );
  }

  const reviewers = [
    ...supervisors.values(),
  ].map(reviewer => ({
    ...reviewer,

    coveredClubIds:
      reviewer.coveredClubIds.sort(),
  }));

  reviewers.sort((a, b) =>
    a.reviewerKey.localeCompare(
      b.reviewerKey,
    ),
  );

  reviewers.push({
    reviewerKey: 'DEANSHIP',

    reviewerType:
      EventReviewerType.DEANSHIP,

    supervisorId: null,

    reviewerAccountId: null,

    coveredClubIds: clubIds,
  });

  return reviewers;
}
type StoredEventReviewer = {
  reviewerKey: string;

  reviewerType: EventReviewerType;

  supervisorId: string | null;

  reviewerAccountId: string | null;

  coveredClubIds: string[];
};

export function eventReviewersMatch(
  required: RequiredEventReviewer[],

  current: StoredEventReviewer[],
): boolean {
  if (required.length !== current.length) {
    return false;
  }

  return required.every(reviewer => {
    const stored = current.find(
      item =>
        item.reviewerKey === reviewer.reviewerKey,
    );

    if (!stored) {
      return false;
    }

    if (
      stored.reviewerType !== reviewer.reviewerType ||

      stored.supervisorId !== reviewer.supervisorId ||

      (
        reviewer.reviewerType ===
          EventReviewerType.SUPERVISOR &&

        stored.reviewerAccountId !==
          reviewer.reviewerAccountId
      )
    ) {
      return false;
    }

    const previous =
      [...stored.coveredClubIds].sort();

    const next =
      [...reviewer.coveredClubIds].sort();

    return (
      previous.length === next.length &&

      previous.every(
        (id, index) => id === next[index],
      )
    );
  });
}