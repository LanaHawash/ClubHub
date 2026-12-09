import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  EventApprovalStatus,
  EventReviewerType,
  EventStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  EventApprovalQueryDto,
  EventApprovalHistoryQueryDto,
} from './dto/event-approval-query.dto';

import {
  eventReviewersMatch,
  RequiredEventReviewer,
} from './event-reviewers';

const reviewEventInclude = {
  club: {
    select: {
      id: true,
      name: true,
      logoUrl: true,
    },
  },

  collaborators: {
    include: {
      club: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
        },
      },
    },
  },

  eligibleFaculties: {
    include: {
      faculty: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  eligibleMajors: {
    include: {
      major: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  approvals: {
  where: {
    eventRevisionId: null,
  },
},
} satisfies Prisma.EventInclude;

type ReviewEvent =
  Prisma.EventGetPayload<{
    include: typeof reviewEventInclude;
  }>;

@Injectable()
export class EventApprovalReadService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  private async getActiveAccount(
    tx: Prisma.TransactionClient,
    accountId: string,
  ) {
    const account = await tx.account.findUnique({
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
      account.status !== AccountStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'An active account is required.',
      );
    }

    return account;
  }

  private async getStaffAccount(
    tx: Prisma.TransactionClient,
    accountId: string,
  ) {
    const account =
      await this.getActiveAccount(
        tx,
        accountId,
      );

    if (
      account.role !== AccountRole.SUPERVISOR &&
      account.role !== AccountRole.DEANSHIP
    ) {
      throw new ForbiddenException(
        'Staff access is required.',
      );
    }

    return account;
  }

  private getCurrentApprovals(
    event: ReviewEvent,
  ) {
    return event.approvals.filter(
      item =>
        item.round === event.approvalRound &&
        item.revision === event.revision &&
        item.supersededAt === null,
    );
  }

  private async getReviewBlockers(
    tx: Prisma.TransactionClient,
    event: ReviewEvent,
  ): Promise<string[]> {
    const blockers: string[] = [];

    if (
      event.collaborators.some(
        item =>
          item.status !== 'ACCEPTED' ||
          item.acceptedRevision !== event.revision,
      )
    ) {
      blockers.push(
        'COLLABORATION_CONSENT_INCOMPLETE',
      );
    }

    const clubIds = [
      ...new Set([
        event.clubId,

        ...event.collaborators.map(
          item => item.clubId,
        ),
      ]),
    ].sort();

    const clubs = await tx.club.findMany({
      where: {
        id: {
          in: clubIds,
        },
      },

      select: {
        id: true,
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

    const reviewers =
      new Map<string, RequiredEventReviewer>();

    if (clubs.length !== clubIds.length) {
      blockers.push(
        'PARTICIPATING_CLUB_NOT_FOUND',
      );
    }

    for (const club of clubs) {
      if (club.status !== 'ACTIVE') {
        blockers.push(
          `CLUB_ARCHIVED:${club.id}`,
        );
      }

      const supervisor = club.supervisor;

      if (
        !supervisor ||
        supervisor.account.role !==
          AccountRole.SUPERVISOR ||
        supervisor.account.status !==
          AccountStatus.ACTIVE
      ) {
        blockers.push(
          `SUPERVISOR_REQUIRED:${club.id}`,
        );

        continue;
      }

      const existing =
        reviewers.get(supervisor.id);

      if (existing) {
        existing.coveredClubIds.push(club.id);
      } else {
        reviewers.set(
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
    }

    const required = [
      ...reviewers.values(),

      {
        reviewerKey: 'DEANSHIP',

        reviewerType:
          EventReviewerType.DEANSHIP,

        supervisorId: null,

        reviewerAccountId: null,

        coveredClubIds: clubIds,
      },
    ];

    if (
      event.status === EventStatus.PENDING_APPROVAL &&

      !eventReviewersMatch(
        required,

        this.getCurrentApprovals(event),
      )
    ) {
      blockers.push(
        'REVIEWER_ASSIGNMENTS_CHANGED',
      );
    }

    const now = new Date();

    if (
      !event.startsAt ||
      event.startsAt <= now
    ) {
      blockers.push(
        'EVENT_START_PASSED_OR_MISSING',
      );
    }

    if (
      event.registrationOpen &&

      (
        !event.registrationDeadlineAt ||
        event.registrationDeadlineAt <= now
      )
    ) {
      blockers.push(
        'REGISTRATION_DEADLINE_PASSED_OR_MISSING',
      );
    }

    return blockers;
  }

  private formatReviewEvent(
    event: ReviewEvent,
  ) {
    return {
      id: event.id,

      title: event.title,

      description: event.description,

      category: event.category,

      status: event.status,

      revision: event.revision,

      approvalRound: event.approvalRound,

      club: event.club,

      collaborators:
        event.collaborators.map(item => ({
          club: item.club,

          status: item.status,

          acceptedRevision:
            item.acceptedRevision,
        })),

      startsAt: event.startsAt,

      endsAt: event.endsAt,

      startDate: event.startDate,

      endDate: event.endDate,

      deliveryMode: event.deliveryMode,

      location: event.location,

      meetingLink: event.meetingLink,

      imageUrl: event.imageUrl,

      registrationOpen:
        event.registrationOpen,

      registrationDeadlineAt:
        event.registrationDeadlineAt,

      capacity: event.capacity,

      eligibility: event.eligibility,

      eligibleFaculties:
        event.eligibleFaculties.map(
          item => item.faculty,
        ),

      eligibleMajors:
        event.eligibleMajors.map(
          item => item.major,
        ),

      isFree: event.isFree,

      memberFee:
        event.memberFee.toFixed(2),

      nonMemberFee:
        event.nonMemberFee.toFixed(2),

      currency: event.currency,

      issuesCertificate:
        event.issuesCertificate,

      submittedAt: event.submittedAt,

      publishedAt: event.publishedAt,
    };
  }

  async findPendingApprovals(
    accountId: string,
    query: EventApprovalQueryDto,
  ) {
    return this.prisma.$transaction(async tx => {
      const account =
        await this.getStaffAccount(
          tx,
          accountId,
        );

      const page = query.page ?? 1;

      const limit = query.limit ?? 20;

      const candidates =
        await tx.eventApproval.findMany({
          where: {
             eventRevisionId: null,
            status:
              EventApprovalStatus.PENDING,

            supersededAt: null,

            event: {
              status:
                EventStatus.PENDING_APPROVAL,

              legacyHistorical: false,
            },

            ...(account.role === AccountRole.DEANSHIP
              ? {
                  reviewerType:
                    EventReviewerType.DEANSHIP,
                }
              : {
                  reviewerType:
                    EventReviewerType.SUPERVISOR,

                  reviewerAccountId:
                    account.id,
                }),
          },

          include: {
            event: {
              include: reviewEventInclude,
            },
          },

          orderBy: [
            {
              createdAt: 'desc',
            },
            {
              id: 'asc',
            },
          ],
        });

      const items: Array<{
        approvalId: string;

        expectedRevision: number;

        expectedRound: number;

        reviewerType: EventReviewerType;

        coveredClubIds: string[];

        blockers: string[];

        canApprove: boolean;

        canReject: boolean;

        event: ReturnType<
          EventApprovalReadService['formatReviewEvent']
        >;
      }> = [];

      for (const candidate of candidates) {
        const event = candidate.event;

        if (
          candidate.round !== event.approvalRound ||

          candidate.revision !== event.revision
        ) {
          continue;
        }

        const blockers =
          await this.getReviewBlockers(
            tx,
            event,
          );

        // Do not expose obsolete assignments
        // to former supervisors.

        if (
          account.role === AccountRole.SUPERVISOR &&

          blockers.some(
            blocker =>
              blocker ===
                'REVIEWER_ASSIGNMENTS_CHANGED' ||

              blocker.startsWith(
                'SUPERVISOR_REQUIRED:',
              ) ||

              blocker.startsWith(
                'CLUB_ARCHIVED:',
              ),
          )
        ) {
          continue;
        }

        items.push({
          approvalId: candidate.id,

          expectedRevision:
            event.revision,

          expectedRound:
            event.approvalRound,

          reviewerType:
            candidate.reviewerType,

          coveredClubIds:
            candidate.coveredClubIds,

          blockers,

          canApprove:
            blockers.length === 0,

          canReject:
            blockers.length === 0,

          event:
            this.formatReviewEvent(event),
        });
      }

      return {
        items: items.slice(
          (page - 1) * limit,

          page * limit,
        ),

        total: items.length,

        page,

        limit,
      };
    });
  }

  async findMyDecisions(
    accountId: string,

    query: EventApprovalHistoryQueryDto,
  ) {
    return this.prisma.$transaction(async tx => {
      const account =
        await this.getStaffAccount(
          tx,

          accountId,
        );

      const page = query.page ?? 1;

      const limit = query.limit ?? 20;

      const where: Prisma.EventApprovalWhereInput = {
         eventRevisionId: null,
        reviewerAccountId: account.id,

        decidedAt: {
          not: null,
        },

        AND: [
          {
            status: {
              in: [
                EventApprovalStatus.APPROVED,

                EventApprovalStatus.REJECTED,
              ],
            },
          },

          ...(query.status
            ? [
                {
                  status: query.status,
                },
              ]
            : []),
        ],
      };

      const total =
        await tx.eventApproval.count({
          where,
        });

      const decisions =
        await tx.eventApproval.findMany({
          where,

          select: {
            id: true,

            eventId: true,

            round: true,

            revision: true,

            reviewerType: true,

            coveredClubIds: true,

            proposalSnapshot: true,

            status: true,

            note: true,

            decidedAt: true,

            supersededAt: true,

            event: {
              select: {
                id: true,

                status: true,

                revision: true,

                approvalRound: true,
              },
            },
          },

          orderBy: [
            {
              decidedAt: 'desc',
            },

            {
              id: 'asc',
            },
          ],

          skip:
            (page - 1) * limit,

          take: limit,
        });

      return {
        items: decisions.map(item => ({
          ...item,

          isCurrent:
            item.revision ===
              item.event.revision &&

            item.round ===
              item.event.approvalRound &&

            item.supersededAt === null,
        })),

        total,

        page,

        limit,
      };
    });
  }

  async findEventApprovalHistory(
    eventId: string,

    accountId: string,
  ) {
    return this.prisma.$transaction(async tx => {
      const account =
        await this.getActiveAccount(
          tx,

          accountId,
        );

      const event =
        await tx.event.findUnique({
          where: {
            id: eventId,
          },

          include:
            reviewEventInclude,
        });

      if (!event) {
        throw new NotFoundException(
          'Event not found.',
        );
      }

      let fullHistory =
        account.role === AccountRole.DEANSHIP;

      let collaboratorAccess = false;

      if (account.role === AccountRole.STUDENT) {
        try {
          await this.clubAdminAssignments
            .assertCanManageClub(
              event.clubId,

              account.id,

              tx,
            );

          fullHistory = true;
        } catch (error) {
          if (
            !(error instanceof ForbiddenException)
          ) {
            throw error;
          }
        }

        if (!fullHistory) {
          for (const collaborator of event.collaborators) {
            try {
              await this.clubAdminAssignments
                .assertCanManageClub(
                  collaborator.clubId,

                  account.id,

                  tx,
                );

              collaboratorAccess = true;

              break;
            } catch (error) {
              if (
                !(error instanceof ForbiddenException)
              ) {
                throw error;
              }
            }
          }
        }
      }

let ownReviews =
  account.role === AccountRole.SUPERVISOR
    ? event.approvals.filter(
        item =>
          item.reviewerAccountId === account.id,
      )
    : [];

if (
  account.role === AccountRole.SUPERVISOR
) {
  const blockers =
    event.status ===
      EventStatus.PENDING_APPROVAL
      ? await this.getReviewBlockers(
          tx,

          event,
        )
      : [];

  const assignmentInvalid =
    blockers.some(
      blocker =>
        blocker ===
          'REVIEWER_ASSIGNMENTS_CHANGED' ||

        blocker.startsWith(
          'SUPERVISOR_REQUIRED:',
        ) ||

        blocker.startsWith(
          'CLUB_ARCHIVED:',
        ) ||

        blocker ===
          'PARTICIPATING_CLUB_NOT_FOUND',
    );

  ownReviews = ownReviews.filter(
    item => {
      const actualDecision =
        item.decidedAt !== null &&

        (
          item.status ===
            EventApprovalStatus.APPROVED ||

          item.status ===
            EventApprovalStatus.REJECTED
        );

      if (actualDecision) {
        return true;
      }

      return (
        !assignmentInvalid &&

        event.status ===
          EventStatus.PENDING_APPROVAL &&

        item.status ===
          EventApprovalStatus.PENDING &&

        item.supersededAt === null &&

        item.round ===
          event.approvalRound &&

        item.revision ===
          event.revision
      );
    },
  );
}

      if (
        !fullHistory &&

        !collaboratorAccess &&

        ownReviews.length === 0
      ) {
        throw new ForbiddenException(
          'You do not have access to this approval history.',
        );
      }

      const visibleApprovals =
        fullHistory || collaboratorAccess
          ? event.approvals
          : ownReviews;

      return {
        eventId: event.id,

        status: event.status,

        revision: event.revision,

        approvalRound: event.approvalRound,

        approvals: visibleApprovals
          .sort(
            (a, b) =>
              b.round - a.round ||

              a.reviewerKey.localeCompare(
                b.reviewerKey,
              ),
          )
          .map(item => ({
            id: item.id,

            round: item.round,

            revision: item.revision,

            reviewerKey: item.reviewerKey,

            reviewerType: item.reviewerType,

            supervisorId: item.supervisorId,

            coveredClubIds:
              item.coveredClubIds,

            status: item.status,

            reviewerAccountId:
              collaboratorAccess
                ? null
                : item.reviewerAccountId,

            note:
              collaboratorAccess
                ? null
                : item.note,

            proposalSnapshot:
              collaboratorAccess
                ? null
                : item.proposalSnapshot,

            decidedAt: item.decidedAt,

            supersededAt: item.supersededAt,

            isCurrent:
              item.round === event.approvalRound &&

              item.revision === event.revision &&

              item.supersededAt === null,
          })),
      };
    });
  }
}