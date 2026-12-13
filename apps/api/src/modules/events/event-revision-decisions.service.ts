import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  eventReviewersMatch,
} from './event-reviewers';

import type {
  RequiredEventReviewer,
} from './event-reviewers';

type PendingDecision = {
  eventId: string;
  revisionId: string;
  eventTitle: string;
  proposedRevision: number;
  baseRevision: number;
  round: number;
  kind: 'COLLABORATION' | 'APPROVAL';
  clubId: string | null;
  submittedAt: Date | null;
};

@Injectable()
export class EventRevisionDecisionsService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly adminAssignments:
      ClubAdminAssignmentsService,
  ) {}

  private async getCurrentReviewers(
    tx: Prisma.TransactionClient,
    clubIds: string[],
  ): Promise<RequiredEventReviewer[] | null> {
    const uniqueIds = [...new Set(clubIds)].sort();

    const clubs = await tx.club.findMany({
      where: {
        id: {
          in: uniqueIds,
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

    if (clubs.length !== uniqueIds.length) {
      return null;
    }

    const supervisors =
      new Map<string, RequiredEventReviewer>();

    for (const club of clubs) {
      const supervisor = club.supervisor;

      if (
        club.status !== 'ACTIVE' ||
        !supervisor ||
        supervisor.account.role !== AccountRole.SUPERVISOR ||
        supervisor.account.status !== AccountStatus.ACTIVE
      ) {
        return null;
      }

      const existing = supervisors.get(
        supervisor.id,
      );

      if (existing) {
        existing.coveredClubIds.push(club.id);
      } else {
        supervisors.set(supervisor.id, {
          reviewerKey: `SUPERVISOR:${supervisor.id}`,
          reviewerType: 'SUPERVISOR',
          supervisorId: supervisor.id,
          reviewerAccountId: supervisor.account.id,
          coveredClubIds: [club.id],
        });
      }
    }

    return [
      ...supervisors.values(),

      {
        reviewerKey: 'DEANSHIP',
        reviewerType: 'DEANSHIP',
        supervisorId: null,
        reviewerAccountId: null,
        coveredClubIds: uniqueIds,
      },
    ];
  }

  async findPendingDecisions(
    accountId: string,
    page = 1,
    limit = 20,
  ) {
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > 2147483647
    ) {
      throw new BadRequestException(
        'Invalid pending decision pagination.',
      );
    }

    return this.prisma.$transaction(
      async tx => {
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

        if (
          account.role !== AccountRole.STUDENT &&
          account.role !== AccountRole.SUPERVISOR &&
          account.role !== AccountRole.DEANSHIP
        ) {
          throw new ForbiddenException(
            'Unsupported event revision decision role.',
          );
        }

        const now = new Date();

        const managedClubIds: string[] = [];

        if (account.role === AccountRole.STUDENT) {
          const assignments =
            await tx.clubAdminAssignment.findMany({
              where: {
                accountId,
                revokedAt: null,
              },

              select: {
                clubId: true,
              },

              distinct: ['clubId'],
            });

          for (const assignment of assignments) {
            try {
              await this.adminAssignments
                .assertCanManageClub(
                  assignment.clubId,
                  accountId,
                  tx,
                );

              managedClubIds.push(
                assignment.clubId,
              );
            } catch (error) {
              if (
                !(error instanceof ForbiddenException)
              ) {
                throw error;
              }
            }
          }

          if (managedClubIds.length === 0) {
            return {
              items: [],
              total: 0,
              page,
              limit,
            };
          }
        }

        const where: Prisma.EventRevisionWhereInput = {
          submittedAt: {
            not: null,
          },

          event: {
            status: 'PUBLISHED',
            legacyHistorical: false,
            cancelledAt: null,

            startsAt: {
              gt: now,
            },

            registrationFrozenAt: {
              not: null,
            },
          },

          ...(account.role === AccountRole.STUDENT
            ? {
                state: 'AWAITING_COLLABORATORS',

                collaborators: {
                  some: {
                    clubId: {
                      in: managedClubIds,
                    },

                    status: 'PENDING',
                  },
                },
              }
            : {
                state: 'PENDING_APPROVAL',

                approvals: {
                  some: {
                    status: 'PENDING',
                    supersededAt: null,

                    ...(account.role === AccountRole.DEANSHIP
                      ? {
                          reviewerType: 'DEANSHIP',
                        }
                      : {
                          reviewerType: 'SUPERVISOR',
                          reviewerAccountId: accountId,
                        }),
                  },
                },
              }),
        };

        const candidates =
          await tx.eventRevision.findMany({
            where,

            include: {
              event: {
                select: {
                  id: true,
                  title: true,
                  clubId: true,
                  revision: true,
                },
              },

              collaborators: {
                select: {
                  clubId: true,
                  status: true,
                },
              },

              approvals: true,
            },

            orderBy: [
              {
                submittedAt: 'desc',
              },
              {
                id: 'asc',
              },
            ],
          });

        const items: PendingDecision[] = [];

        for (const candidate of candidates) {
          if (
            candidate.baseRevision !==
              candidate.event.revision
          ) {
            continue;
          }

          const common = {
            eventId: candidate.event.id,
            revisionId: candidate.id,
            eventTitle: candidate.event.title,
            proposedRevision:
              candidate.proposedRevision,
            baseRevision:
              candidate.baseRevision,
            round: candidate.round,
            submittedAt: candidate.submittedAt,
          };

          if (account.role === AccountRole.STUDENT) {
            for (
              const collaborator
              of candidate.collaborators
            ) {
              if (
                collaborator.status !== 'PENDING' ||
                !managedClubIds.includes(
                  collaborator.clubId,
                )
              ) {
                continue;
              }

              items.push({
                ...common,
                kind: 'COLLABORATION',
                clubId: collaborator.clubId,
              });
            }

            continue;
          }

          if (
            candidate.collaborators.some(
              item => item.status !== 'ACCEPTED',
            )
          ) {
            continue;
          }

          const approvals =
            candidate.approvals.filter(
              item =>
                item.supersededAt === null &&
                item.round === candidate.round &&
                item.revision ===
                  candidate.proposedRevision,
            );

          const currentReviewers =
            await this.getCurrentReviewers(
              tx,

              [
                candidate.event.clubId,

                ...candidate.collaborators.map(
                  item => item.clubId,
                ),
              ],
            );

          if (
            !currentReviewers ||
            !eventReviewersMatch(
              currentReviewers,
              approvals,
            )
          ) {
            continue;
          }

          const pending = approvals.some(
            approval =>
              approval.status === 'PENDING' &&
              (
                (
                  account.role === AccountRole.DEANSHIP &&
                  approval.reviewerType === 'DEANSHIP'
                ) ||
                (
                  account.role === AccountRole.SUPERVISOR &&
                  approval.reviewerType === 'SUPERVISOR' &&
                  approval.reviewerAccountId === accountId
                )
              ),
          );

          if (pending) {
            items.push({
              ...common,
              kind: 'APPROVAL',
              clubId: null,
            });
          }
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
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }
}