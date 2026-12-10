import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  EventApprovalStatus,
  EventCollaborationStatus,
  EventReviewerType,
  EventStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  EventApprovalDto,
} from './dto/event-approval.dto';

import {
  resolveRequiredEventReviewers,
  eventReviewersMatch,
} from './event-reviewers';

import {
  createEventApprovalRound,
  supersedeEventApprovalRound,
} from './event-approval-round';

import {
  createEventProposalSnapshot,
} from './event-proposal-snapshot';

import {
  assertEventReadyForSubmission,
} from './event-submission-validation';

const approvalEventInclude = {
  collaborators: true,

  eligibleFaculties: true,

  eligibleMajors: true,

  approvals: {
    where: {
      eventRevisionId: null,
    },
  },
} satisfies Prisma.EventInclude;

type ApprovalEvent =
  Prisma.EventGetPayload<{
    include: typeof approvalEventInclude;
  }>;


  import {
  EventOrganizerParticipationService,
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import {
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  lockMembershipClub,
} from '../../shared/membership/membership-lock';

@Injectable()
export class EventApprovalService {
 constructor(
  private readonly prisma: PrismaService,

  private readonly organizerParticipation:
    EventOrganizerParticipationService,
) {}

  private async lockEvent(
    tx: Prisma.TransactionClient,

    eventId: string,
  ): Promise<ApprovalEvent> {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`
      SELECT "id"
      FROM "Event"
      WHERE "id" = ${eventId}::uuid
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    return tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      include: approvalEventInclude,
    });
  }

  private assertExpectedVersion(
    event: ApprovalEvent,

    dto: EventApprovalDto,
  ) {
    if (
      event.revision !==
      dto.expectedRevision
    ) {
      throw new ConflictException({
        code: 'STALE_EVENT_REVISION',

        message:
          'The event proposal has changed. Review the new proposal before deciding.',

        currentRevision:
          event.revision,
      });
    }

    if (
      event.approvalRound !==
      dto.expectedRound
    ) {
      throw new ConflictException({
        code: 'STALE_APPROVAL_ROUND',

        message:
          'This approval round is no longer current.',

        currentRound:
          event.approvalRound,
      });
    }
  }

  private getCurrentApprovals(
    event: ApprovalEvent,
  ) {
    return event.approvals.filter(
      approval =>
        approval.round ===
          event.approvalRound &&

        approval.revision ===
          event.revision,
    );
  }

  private async resolveActingReviewer(
    tx: Prisma.TransactionClient,

    event: ApprovalEvent,

    accountId: string,
  ) {
    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          id: true,

          role: true,

          status: true,
        },
      });

    if (
      !account ||

      account.status !==
        AccountStatus.ACTIVE ||

      (
        account.role !==
          AccountRole.SUPERVISOR &&

        account.role !==
          AccountRole.DEANSHIP
      )
    ) {
      throw new ForbiddenException(
        'An active staff account is required.',
      );
    }

    const approvals =
      this.getCurrentApprovals(
        event,
      );

    const approval = approvals.find(
      item =>
        account.role ===
          AccountRole.DEANSHIP

          ? item.reviewerType ===
            EventReviewerType.DEANSHIP

          : item.reviewerType ===
              EventReviewerType.SUPERVISOR &&

            item.reviewerAccountId ===
              accountId,
    );

    if (!approval) {
      throw new ForbiddenException(
        'You are not a required reviewer of this event.',
      );
    }

    return approval;
  }
private async reconcileCurrentReviewers(
  tx: Prisma.TransactionClient,

  event: ApprovalEvent,
) {
  const participatingClubIds = [
    event.clubId,

    ...event.collaborators.map(
      item => item.clubId,
    ),
  ];

  const consentComplete =
    event.collaborators.every(
      item =>
        item.status ===
          EventCollaborationStatus.ACCEPTED &&

        item.acceptedRevision ===
          event.revision,
    );

  try {
    if (!consentComplete) {
      throw new ConflictException({
        code: 'COLLABORATION_PENDING',

        message:
          'Collaboration consent is incomplete.',
      });
    }

    const reviewers =
      await resolveRequiredEventReviewers(
        tx,

        participatingClubIds,
      );

    const current =
      this.getCurrentApprovals(event);

    const roundCurrent =
      current.every(
        item =>
          item.supersededAt === null,
      );

    if (
      roundCurrent &&

      eventReviewersMatch(
        reviewers,

        current,
      )
    ) {
      return null;
    }

    const now = new Date();

    assertEventReadyForSubmission(
      {
        ...event,

        eligibleFacultyIds:
          event.eligibleFaculties.map(
            item => item.facultyId,
          ),

        eligibleMajorIds:
          event.eligibleMajors.map(
            item => item.majorId,
          ),
      },

      now,
    );

    await supersedeEventApprovalRound(
      tx,

      event.id,

      event.approvalRound,

      now,
    );

    const nextRound =
      event.approvalRound + 1;

    await createEventApprovalRound(
      tx,

      event.id,

      event.revision,

      nextRound,

      reviewers,

      createEventProposalSnapshot(event),
    );

    await tx.event.update({
      where: {
        id: event.id,
      },

      data: {
        approvalRound: nextRound,

        status:
          EventStatus.PENDING_APPROVAL,
      },
    });

    return {
      eventId: event.id,

      code: 'APPROVAL_ROUND_REFRESHED',

      message:
        'Reviewer assignments changed. A new approval round was created.',

      status:
        EventStatus.PENDING_APPROVAL,

      revision: event.revision,

      approvalRound: nextRound,

      publishedAt: null,

      decision: null,
    };
  } catch (error) {
    if (
      !(error instanceof ConflictException) &&

      !(error instanceof BadRequestException)
    ) {
      throw error;
    }

    await supersedeEventApprovalRound(
      tx,

      event.id,

      event.approvalRound,
    );

    await tx.event.update({
      where: {
        id: event.id,
      },

      data: {
        status:
          EventStatus.AWAITING_COLLABORATORS,
      },
    });

    return {
      eventId: event.id,

      code: 'APPROVAL_ROUND_BLOCKED',

      message:
        'The previous approval round is no longer valid. Resolve the proposal blockers before continuing.',

      blocker: error.getResponse(),

      status:
        EventStatus.AWAITING_COLLABORATORS,

      revision: event.revision,

      approvalRound:
        event.approvalRound,

      publishedAt: null,

      decision: null,
    };
  }
}
  private async decisionResponse(
    tx: Prisma.TransactionClient,

    eventId: string,

    approvalId: string,
  ) {
    const event =
      await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        select: {
          id: true,

          status: true,

          revision: true,

          approvalRound: true,

          publishedAt: true,
        },
      });

   const decision =
  await tx.eventApproval.findUniqueOrThrow({
    where: {
      id: approvalId,

      eventId,

      eventRevisionId: null,
    },
  });

    return {
      eventId: event.id,

      status: event.status,

      revision: event.revision,

      approvalRound:
        event.approvalRound,

      publishedAt:
        event.publishedAt,

      decision: {
        id: decision.id,

        reviewerType:
          decision.reviewerType,

        reviewerAccountId:
          decision.reviewerAccountId,

        status: decision.status,

        note: decision.note,

        decidedAt:
          decision.decidedAt,
      },
    };
  }

  async decide(
    eventId: string,

    accountId: string,

    dto: EventApprovalDto,

    decision: 'APPROVED' | 'REJECTED',
  ) {
    const note =
      dto.note?.trim() || null;

    if (
      decision === 'REJECTED' &&
      !note
    ) {
      throw new BadRequestException(
        'A rejection explanation is required.',
      );
    }

    if (
      note &&
      note.length > 2000
    ) {
      throw new BadRequestException(
        'Review notes cannot exceed 2000 characters.',
      );
    }

   const result = await this.prisma.$transaction(async tx => {
  /*
   * Read the participating club identities before
   * acquiring transaction locks.
   */
  const initialEvent =
    await tx.event.findUnique({
      where: {
        id: eventId,
      },

      select: {
        clubId: true,

        revision: true,

        collaborators: {
          select: {
            clubId: true,

            status: true,

            acceptedRevision: true,
          },
        },
      },
    });

  if (!initialEvent) {
    throw new NotFoundException(
      'Event not found.',
    );
  }

  const initialClubIds =
    getParticipatingEventClubIds(
      initialEvent,
    );

  /*
   * Acquire participating club locks before
   * acquiring the event lock.
   */
  for (const clubId of initialClubIds) {
    await lockMembershipClub(
      tx,

      clubId,
    );
  }

  const event =
    await this.lockEvent(
      tx,

      eventId,
    );

  /*
   * The proposal might have changed while
   * this transaction waited for its locks.
   *
   * Never acquire newly discovered club locks
   * after the event lock.
   */
  const currentClubIds =
    getParticipatingEventClubIds(
      event,
    );

  if (
    initialEvent.revision !== event.revision ||

    JSON.stringify(initialClubIds) !==
      JSON.stringify(currentClubIds)
  ) {
    throw new ConflictException({
      code: 'EVENT_PARTICIPATION_CHANGED',

      message:
        'The event participation changed. Refresh the event before retrying.',
    });
  }

      this.assertExpectedVersion(
        event,

        dto,
      );

      const approval =
        await this.resolveActingReviewer(
          tx,

          event,

          accountId,
        );

      // Identical retries preserve the original
      // decision, actor, note and timestamp.

      if (
        approval.status === decision &&

        approval.reviewerAccountId ===
          accountId &&

        approval.supersededAt === null
      ) {
        return this.decisionResponse(
          tx,

          eventId,

          approval.id,
        );
      }

      if (
        event.status !==
          EventStatus.PENDING_APPROVAL ||

        event.legacyHistorical
      ) {
        throw new ConflictException({
          code: 'EVENT_NOT_PENDING_APPROVAL',

          message:
            'This event is not awaiting staff approval.',
        });
      }

      if (
        approval.status !==
          EventApprovalStatus.PENDING ||

        approval.supersededAt !== null
      ) {
        throw new ConflictException({
          code: 'ALREADY_DECIDED',

          message:
            'This review has already been decided.',
        });
      }

const reconciliation =
  await this.reconcileCurrentReviewers(
    tx,

    event,
  );

if (reconciliation) {
  return reconciliation;
}

      // Recheck the acting account after waiting
      // for participating club/reviewer locks.

      await tx.$queryRaw`
        SELECT "id"
        FROM "Account"
        WHERE "id" = ${accountId}::uuid
        FOR UPDATE
      `;

      await this.resolveActingReviewer(
        tx,

        event,

        accountId,
      );

      const now =
  await getEventTransactionTime(tx);

      if (decision === 'APPROVED') {
        assertEventReadyForSubmission(
          {
            ...event,

            eligibleFacultyIds:
              event.eligibleFaculties.map(
                item => item.facultyId,
              ),

            eligibleMajorIds:
              event.eligibleMajors.map(
                item => item.majorId,
              ),
          },

          now,
        );
      }

     await tx.eventApproval.update({
  where: {
    id: approval.id,

    eventId,

    eventRevisionId: null,
  },

  data: {
    status: decision,

    reviewerAccountId:
      accountId,

    note,

    decidedAt: now,
  },
});

      if (decision === 'REJECTED') {
        // Preserve completed decisions.
        // Close only the remaining pending votes.

        await tx.eventApproval.updateMany({
          where: {
            eventId,
            eventRevisionId: null,

            round:
              event.approvalRound,

            revision:
              event.revision,

            status:
              EventApprovalStatus.PENDING,
          },

          data: {
            status:
              EventApprovalStatus.SUPERSEDED,

            supersededAt: now,
          },
        });

        await tx.event.update({
          where: {
            id: eventId,
          },

          data: {
            status:
              EventStatus.REJECTED,

            submittedAt: null,
          },
        });

        return this.decisionResponse(
          tx,

          eventId,

          approval.id,
        );
      }

      // Determine whether ALL current required
      // reviewers have approved.

      const remaining =
        await tx.eventApproval.count({
          where: {
            eventId,
            eventRevisionId: null,

            round:
              event.approvalRound,

            revision:
              event.revision,

            OR: [
              {
                status: {
                  not:
                    EventApprovalStatus.APPROVED,
                },
              },

              {
                supersededAt: {
                  not: null,
                },
              },
            ],
          },
        });

      if (remaining === 0) {
    const publicationTime =
    await getEventTransactionTime(tx);

        // Final timing validation immediately
        // before publication.

        assertEventReadyForSubmission(
          {
            ...event,

            eligibleFacultyIds:
              event.eligibleFaculties.map(
                item => item.facultyId,
              ),

            eligibleMajorIds:
              event.eligibleMajors.map(
                item => item.majorId,
              ),
          },

          publicationTime,
        );

        await tx.event.update({
          where: {
            id: eventId,
          },

          data: {
            status:
              EventStatus.PUBLISHED,

            publishedAt:
              publicationTime,
          },
        });

        /*
          * Automatically confirm effective board members
          * as organizers within the publication transaction.
          *
          * Publication and organizer participation must
          * commit or roll back together.
          */
         await this.organizerParticipation
            .assignOrganizers(
              tx,

              eventId,

              publicationTime,
            );
      }

      return this.decisionResponse(
        tx,

        eventId,

        approval.id,
      );
    });
  
if ('code' in result) {
  throw new ConflictException(result);
}

return result;
}
}