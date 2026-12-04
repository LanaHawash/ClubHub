import {
  EventApprovalStatus,
  Prisma,
} from '../../generated/prisma/client';

import type {
  RequiredEventReviewer,
} from './event-reviewers';

export async function supersedeEventApprovalRound(
  tx: Prisma.TransactionClient,
  eventId: string,
  round: number,
  now: Date = new Date(),
): Promise<void> {
  // Pending votes were never completed.

  await tx.eventApproval.updateMany({
    where: {
      eventId,
      round,

      status: EventApprovalStatus.PENDING,

      supersededAt: null,
    },

    data: {
      status: EventApprovalStatus.SUPERSEDED,

      supersededAt: now,
    },
  });

  // Preserve actual historical decisions.
  // Mark them as no longer applicable.

  await tx.eventApproval.updateMany({
    where: {
      eventId,
      round,

      status: {
        in: [
          EventApprovalStatus.APPROVED,
          EventApprovalStatus.REJECTED,
        ],
      },

      supersededAt: null,
    },

    data: {
      supersededAt: now,
    },
  });
}
export async function createEventApprovalRound(
  tx: Prisma.TransactionClient,

  eventId: string,

  revision: number,

  round: number,

  reviewers: RequiredEventReviewer[],

  snapshot: Prisma.InputJsonObject,
): Promise<void> {
  await tx.eventApproval.createMany({
    data: reviewers.map(reviewer => ({
      eventId,

      revision,

      round,

      reviewerKey:
        reviewer.reviewerKey,

      reviewerType:
        reviewer.reviewerType,

      supervisorId:
        reviewer.supervisorId,

      reviewerAccountId:
        reviewer.reviewerAccountId,

      coveredClubIds:
        reviewer.coveredClubIds,

      proposalSnapshot:
        snapshot,

      status:
        EventApprovalStatus.PENDING,
    })),
  });
}