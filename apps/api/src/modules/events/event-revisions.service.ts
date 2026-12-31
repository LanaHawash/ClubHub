import { notifyEventTransition } from '../../shared/events/event-transition-notifications';
import { eventNotificationRevisionTarget } from '../../shared/events/event-notification-targets';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  reconcileRevisionPaymentTerms,
} from './event-revision-payment-reconciliation';

import type {
  Event,
  EventRevision,
} from '../../generated/prisma/client';

import {
  resolveEventCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  EventMaterialRevisionDto,
} from './dto/event-material-revision.dto';

import {
  normalizeMaterialRevision,
  buildMaterialRevisionSnapshot,
  readMaterialRevisionSnapshot,
  assertImmutableMaterialSnapshot,
  eventRevisionSnapshotsMatch,
} from './event-material-revision';

import type {
  NormalizedMaterialRevision,
} from './event-material-revision';

import {
  createEventProposalSnapshot,
} from './event-proposal-snapshot';

import {
  assertEventReadyForSubmission,
} from './event-submission-validation';

import {
  resolveRequiredEventReviewers,
  eventReviewersMatch,
} from './event-reviewers';

import {
  supersedeEventApprovalRound,
} from './event-approval-round';

import {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';


import {
  reconcileEventInvitations,
} from '../../shared/events/event-invitation-lifecycle';

import {
  getEventParticipatingClubIds,
  getEventSupervisorRecipients,
} from '../../shared/events/event-notification-recipients';

import {
  getMaterialWithdrawalRecipients,
} from '../../shared/events/event-material-withdrawal-recipients';

const revisionInclude = {
  collaborators: {
    orderBy: {
      clubId: 'asc',
    },
  },

  approvals: {
    orderBy: [
      {
        round: 'desc',
      },

      {
        reviewerKey: 'asc',
      },
    ],
  },
} satisfies Prisma.EventRevisionInclude;

type PublishedEventRecord = Prisma.EventGetPayload<{
  include: { collaborators: true; eligibleFaculties: true; eligibleMajors: true };
}>;

@Injectable()
export class EventRevisionsService {
  constructor(
  private readonly prisma:
    PrismaService,

  private readonly adminAssignments:
    ClubAdminAssignmentsService,

  private readonly organizers:
    EventOrganizerParticipationService,
) {}

  private async loadPublishedEvent(
    tx: Prisma.TransactionClient,
    eventId: string,
  ): Promise<PublishedEventRecord> {
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found.');

    // Callers hold the event lock. Sequential collection reads avoid queuing
    // sibling relation queries on the same transaction connection.
    const where = { eventId };
    const collaborators = await tx.eventClub.findMany({ where });
    const eligibleFaculties = await tx.eventEligibleFaculty.findMany({ where });
    const eligibleMajors = await tx.eventEligibleMajor.findMany({ where });
    return { ...event, collaborators, eligibleFaculties, eligibleMajors };
  }

  private assertRevisionAllowed(
    event: Event,

    now: Date,
  ) {
    if (
      event.status !== 'PUBLISHED' ||

      event.legacyHistorical ||

      event.cancelledAt ||

      !event.startsAt ||

      now >= event.startsAt
    ) {
      throw new ConflictException({
        code: 'EVENT_REVISION_NOT_ALLOWED',

        message:
          'Only future published events may receive material revisions.',
      });
    }
  }

  private async lockActiveAccount(
    tx: Prisma.TransactionClient,

    accountId: string,
  ) {
    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "Account"
      WHERE "id" = ${accountId}::uuid
      FOR UPDATE
    `;

    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },
      });

    if (
      !account ||

      account.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'An active account is required.',
      );
    }

    return account;
  }

  private async assertClubAdministrator(
    tx: Prisma.TransactionClient,

    clubId: string,

    accountId: string,
  ) {
    await this.lockActiveAccount(
      tx,
      accountId,
    );

    const assignment =
      await this.adminAssignments.assertCanManageClub(
        clubId,
        accountId,
        tx,
      );

    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "ClubAdminAssignment"
      WHERE "id" = ${assignment.id}::uuid
      FOR UPDATE
    `;

    const current =
      await tx.clubAdminAssignment.findUniqueOrThrow({
        where: {
          id: assignment.id,
        },
      });

    await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "BoardAppointment"
      WHERE "id" =
        ${current.boardAppointmentId}::uuid
      FOR UPDATE
    `;

    await this.adminAssignments.assertCanManageClub(
      clubId,
      accountId,
      tx,
    );
  }

  private async loadRevision(
    tx: Prisma.TransactionClient,

    eventId: string,

    revisionId: string,
  ) {
    const revision =
      await tx.eventRevision.findFirst({
        where: {
          id: revisionId,
          eventId,
        },

        include:
          revisionInclude,
      });

    if (!revision) {
      throw new NotFoundException(
        'Event revision not found.',
      );
    }

    return revision;
  }

  /**
   * Candidate clubs must be included in the
   * initial club lock set before locking Event.
   */
  private async lockRevisionContext(
    tx: Prisma.TransactionClient,

    eventId: string,

    revisionId: string,

    additionalClubIds: string[] = [],
  ) {
    const initial =
      await this.loadRevision(
        tx,
        eventId,
        revisionId,
      );

    const initialClubIds =
      initial.collaborators
        .map(item => item.clubId)
        .sort();

    await lockEventWithClubs(
      tx,

      eventId,

      [
        ...initialClubIds,
        ...additionalClubIds,
      ],
    );

    const revision =
      await this.loadRevision(
        tx,
        eventId,
        revisionId,
      );

    const currentClubIds =
      revision.collaborators
        .map(item => item.clubId)
        .sort();

    if (
      JSON.stringify(initialClubIds) !==
        JSON.stringify(currentClubIds)
    ) {
      throw new ConflictException({
        code: 'EVENT_REVISION_CHANGED',

        message:
          'The candidate participants changed. Refresh and retry.',
      });
    }

    const event =
      await this.loadPublishedEvent(
        tx,
        eventId,
      );

    return {
      event,
      revision,
    };
  }

  private assertBaseRevision(
    event: Event,

    revision: EventRevision,
  ) {
    if (
      revision.baseRevision !==
        event.revision
    ) {
      throw new ConflictException({
        code: 'STALE_EVENT_REVISION',

        message:
          'This candidate no longer matches the published event revision.',
      });
    }
  }

  private assertDraft(
    revision: EventRevision,
  ) {
    if (revision.state !== 'DRAFT') {
      throw new ConflictException({
        code: 'EVENT_REVISION_NOT_EDITABLE',

        message:
          'Only draft material revisions may be edited or submitted.',
      });
    }
  }

  private async assertActiveClubs(
    tx: Prisma.TransactionClient,

    clubIds: string[],
  ) {
    const uniqueIds = [
      ...new Set(clubIds),
    ];

    const clubs =
      await tx.club.findMany({
        where: {
          id: {
            in: uniqueIds,
          },

          status: 'ACTIVE',
        },

        select: {
          id: true,
        },
      });

    if (
      clubs.length !==
        uniqueIds.length
    ) {
      throw new ConflictException({
        code: 'EVENT_PARTICIPATING_CLUB_ARCHIVED',

        message:
          'All proposed participating clubs must exist and be active.',
      });
    }
  }

  private async assertCapacity(
    tx: Prisma.TransactionClient,

    eventId: string,

    capacity: number | null,
  ) {
    if (capacity === null) {
      return;
    }

    const confirmedAttendeeCount =
      await tx.eventRegistration.count({
        where: {
          eventId,

          participationType:
            'ATTENDEE',

          status: 'CONFIRMED',
        },
      });

    if (
      capacity <
        confirmedAttendeeCount
    ) {
      throw new ConflictException({
        code: 'CAPACITY_BELOW_CONFIRMED_ATTENDEES',

        message:
          'Capacity cannot be below the confirmed attendee count.',

        confirmedAttendeeCount,

        proposedCapacity:
          capacity,
      });
    }
  }

  /**
   * Reuse existing Sprint 8 submission validation.
   *
   * An unchanged, already elapsed registration
   * deadline must not be artificially extended
   * merely because another field changes.
   */
  private validateCandidate(
    event: PublishedEventRecord,

    candidate:
      NormalizedMaterialRevision,

    now: Date,
  ) {
    const deadlineUnchanged =
      candidate.registrationDeadlineAt
        ?.getTime() ===
      event.registrationDeadlineAt
        ?.getTime();

    const historicalDeadline =
      deadlineUnchanged &&

      candidate.registrationDeadlineAt !== null &&

      candidate.registrationDeadlineAt <= now;

    /*
     * The existing validator requires a future
     * registration deadline.
     *
     * Only an unchanged existing elapsed deadline
     * is exempted from that particular validation.
     */
    const validationDeadline =
      historicalDeadline
        ? new Date(
            now.getTime() + 1,
          )
        : candidate.registrationDeadlineAt;

    assertEventReadyForSubmission(
      {
        ...event,

        startsAt:
          candidate.startsAt,

        endsAt:
          candidate.endsAt,

        startDate:
          candidate.startDate,

        endDate:
          candidate.endDate,

        deliveryMode:
          candidate.deliveryMode,

        location:
          candidate.location,

        meetingLink:
          candidate.deliveryMode === 'ONLINE' &&
          event.deliveryMode === 'ONLINE'
            ? event.meetingLink
            : null,

        registrationDeadlineAt:
          validationDeadline,

        capacity:
          candidate.capacity,

        issuesCertificate:
          candidate.issuesCertificate,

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

  private assertMaterialChange(
    event: PublishedEventRecord,

    candidate:
      NormalizedMaterialRevision,
  ) {
    const currentClubIds =
      event.collaborators
        .filter(
          item =>
            item.status === 'ACCEPTED' &&

            item.acceptedRevision ===
              event.revision,
        )
        .map(item => item.clubId)
        .sort();

    const changed =
      event.startsAt?.getTime() !==
        candidate.startsAt.getTime() ||

      event.endsAt?.getTime() !==
        candidate.endsAt?.getTime() ||

      event.deliveryMode !==
        candidate.deliveryMode ||

      event.location !==
        candidate.location ||

      event.capacity !==
        candidate.capacity ||

      event.issuesCertificate !==
        candidate.issuesCertificate ||

      event.registrationDeadlineAt
        ?.getTime() !==
        candidate.registrationDeadlineAt
          ?.getTime() ||

      JSON.stringify(currentClubIds) !==
        JSON.stringify(
          candidate.collaboratingClubIds,
        );

    if (!changed) {
      throw new BadRequestException({
        code: 'NO_MATERIAL_EVENT_CHANGE',

        message:
          'At least one material event field must change.',
      });
    }
  }

  private async nextProposedRevision(
    tx: Prisma.TransactionClient,

    event: Event,
  ) {
    const result =
      await tx.eventRevision.aggregate({
        where: {
          eventId:
            event.id,
        },

        _max: {
          proposedRevision: true,
        },
      });

    const proposedRevision =
      Math.max(
        event.revision,

        result._max.proposedRevision ??
          0,
      ) + 1;

    if (
      proposedRevision >
        2147483647
    ) {
      throw new ConflictException(
        'Event revision limit reached.',
      );
    }

    return proposedRevision;
  }

  private async nextApprovalRound(
    tx: Prisma.TransactionClient,

    event: Event,
  ) {
    const approvals =
      await tx.eventApproval.aggregate({
        where: {
          eventId:
            event.id,
        },

        _max: {
          round: true,
        },
      });

    const revisions =
      await tx.eventRevision.aggregate({
        where: {
          eventId:
            event.id,
        },

        _max: {
          round: true,
        },
      });

    const round =
      Math.max(
        event.approvalRound,

        approvals._max.round ?? 0,

        revisions._max.round ?? 0,
      ) + 1;

    if (round > 2147483647) {
      throw new ConflictException(
        'Event approval round limit reached.',
      );
    }

    return round;
  }

  private async resolveRevisionReadAccess(
  tx: Prisma.TransactionClient,

  event: PublishedEventRecord,

  revision: Prisma.EventRevisionGetPayload<{
    include: typeof revisionInclude;
  }>,

  accountId: string,
) {
  const account =
    await this.lockActiveAccount(
      tx,
      accountId,
    );

  if (
    account.role === 'DEANSHIP'
  ) {
    return 'DEANSHIP' as const;
  }

  const candidateClubIds =
    revision.collaborators.map(
      item => item.clubId,
    );

  const currentClubIds =
    event.collaborators
      .filter(
        item =>
          item.status === 'ACCEPTED' &&

          item.acceptedRevision ===
            event.revision,
      )
      .map(item => item.clubId);

  const affectedClubIds = [
    ...new Set([
      event.clubId,

      ...candidateClubIds,

      ...currentClubIds,
    ]),
  ];

  if (
    account.role === 'STUDENT'
  ) {
    try {
      await this.assertClubAdministrator(
        tx,

        event.clubId,

        accountId,
      );

      return 'PRIMARY_ADMIN' as const;
    } catch (error) {
      if (
        !(error instanceof ForbiddenException)
      ) {
        throw error;
      }
    }
  }

  /*
   * Unsubmitted drafts remain private
   * to the organizer and Deanship.
   */
  if (
    revision.state === 'DRAFT'
  ) {
    throw new ForbiddenException(
      'This material revision has not been submitted.',
    );
  }

  if (
    account.role === 'STUDENT'
  ) {
    for (const clubId of affectedClubIds) {
      if (
        clubId === event.clubId
      ) {
        continue;
      }

      try {
        await this.assertClubAdministrator(
          tx,

          clubId,

          accountId,
        );

        return 'COLLABORATOR_ADMIN' as const;
      } catch (error) {
        if (
          !(error instanceof ForbiddenException)
        ) {
          throw error;
        }
      }
    }
  }

  if (
    account.role === 'SUPERVISOR'
  ) {
    const supervisedClub =
      await tx.club.findFirst({
        where: {
          id: {
            in: affectedClubIds,
          },

          status: 'ACTIVE',

          supervisor: {
            accountId,
          },
        },

        select: {
          id: true,
        },
      });

    if (
      supervisedClub
    ) {
      return 'SUPERVISOR' as const;
    }
  }

  throw new ForbiddenException(
    'You are not authorized to view this material revision.',
  );
}

private formatRevisionSummary(
  revision: Prisma.EventRevisionGetPayload<{
    include: typeof revisionInclude;
  }>,
) {
  return {
    id:
      revision.id,

    eventId:
      revision.eventId,

    baseRevision:
      revision.baseRevision,

    proposedRevision:
      revision.proposedRevision,

    round:
      revision.round,

    state:
      revision.state,

    createdAt:
      revision.createdAt,

    updatedAt:
      revision.updatedAt,

    submittedAt:
      revision.submittedAt,

    resolvedAt:
      revision.resolvedAt,

    note:
      revision.note,

    collaborationSummary: {
      total:
        revision.collaborators.length,

      accepted:
        revision.collaborators.filter(
          item =>
            item.status === 'ACCEPTED',
        ).length,

      pending:
        revision.collaborators.filter(
          item =>
            item.status === 'PENDING',
        ).length,

      declined:
        revision.collaborators.filter(
          item =>
            item.status === 'DECLINED',
        ).length,
    },

    approvalSummary: {
      total:
        revision.approvals.length,

      approved:
        revision.approvals.filter(
          item =>
            item.status === 'APPROVED' &&

            item.supersededAt === null,
        ).length,

      pending:
        revision.approvals.filter(
          item =>
            item.status === 'PENDING' &&

            item.supersededAt === null,
        ).length,
    },
  };
}

async findRevisions(
  eventId: string,

  accountId: string,

  activeOnly = false,

  page = 1,

  limit = 20,
) {
  if (
    !Number.isSafeInteger(page) ||

    page < 1 ||

    !Number.isSafeInteger(limit) ||

    limit < 1 ||

    limit > 100 ||

    (page - 1) * limit >
      2147483647
  ) {
    throw new BadRequestException(
      'Invalid revision pagination.',
    );
  }

  return withEventTransactionRetry(
    () =>
      this.prisma.$transaction(
        async tx => {
          /*
           * Discover candidate club IDs before
           * acquiring the event lock.
           */
          const initial =
            await tx.eventRevision.findMany({
              where: {
                eventId,
              },

              select: {
                id: true,

                collaborators: {
                  select: {
                    clubId: true,
                  },
                },
              },
            });

          const getClubIds = (
            records: typeof initial,
          ) =>
            [
              ...new Set(
                records.flatMap(
                  item =>
                    item.collaborators.map(
                      club => club.clubId,
                    ),
                ),
              ),
            ].sort();

          const initialClubIds =
            getClubIds(initial);

          await lockEventWithClubs(
            tx,

            eventId,

            initialClubIds,
          );

          const event =
            await this.loadPublishedEvent(
              tx,

              eventId,
            );

          const current =
            await tx.eventRevision.findMany({
              where: {
                eventId,
              },

              select: {
                id: true,

                collaborators: {
                  select: {
                    clubId: true,
                  },
                },
              },
            });

          if (
            JSON.stringify(initialClubIds) !==
              JSON.stringify(
                getClubIds(current),
              )
          ) {
            throw new ConflictException({
              code: 'EVENT_REVISION_CHANGED',

              message:
                'Revision participants changed. Refresh and retry.',
            });
          }

          const account =
            await this.lockActiveAccount(
              tx,

              accountId,
            );

          let canAccessPublishedEvent =
            account.role === 'DEANSHIP';

          const publishedClubIds = [
            event.clubId,

            ...event.collaborators
              .filter(
                item =>
                  item.status === 'ACCEPTED' &&

                  item.acceptedRevision ===
                    event.revision,
              )
              .map(item => item.clubId),
          ];

          if (
            account.role === 'STUDENT'
          ) {
            for (const clubId of publishedClubIds) {
              try {
                await this.assertClubAdministrator(
                  tx,

                  clubId,

                  accountId,
                );

                canAccessPublishedEvent =
                  true;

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

          if (
            account.role === 'SUPERVISOR'
          ) {
            const supervisedClub =
              await tx.club.findFirst({
                where: {
                  id: {
                    in: publishedClubIds,
                  },

                  status: 'ACTIVE',

                  supervisor: {
                    accountId,
                  },
                },

                select: {
                  id: true,
                },
              });

            canAccessPublishedEvent =
              supervisedClub !== null;
          }

          const revisions =
            await tx.eventRevision.findMany({
              where: {
                eventId,
              },

              include:
                revisionInclude,

              orderBy: [
                {
                  proposedRevision: 'desc',
                },

                {
                  id: 'asc',
                },
              ],
            });

          const accessible: Array<
            ReturnType<
              EventRevisionsService[
                'formatRevisionSummary'
              ]
            >
          > = [];

          let hasRevisionAccess =
            false;

          for (const revision of revisions) {
            try {
              await this.resolveRevisionReadAccess(
                tx,

                event,

                revision,

                accountId,
              );

              hasRevisionAccess =
                true;

              if (
                activeOnly &&

                revision.state !== 'DRAFT' &&

                revision.state !==
                  'AWAITING_COLLABORATORS' &&

                revision.state !==
                  'PENDING_APPROVAL'
              ) {
                continue;
              }

              accessible.push(
                this.formatRevisionSummary(
                  revision,
                ),
              );
            } catch (error) {
              if (
                !(error instanceof ForbiddenException)
              ) {
                throw error;
              }
            }
          }

          if (
            !canAccessPublishedEvent &&

            !hasRevisionAccess
          ) {
            throw new ForbiddenException(
              'You are not authorized to discover revisions for this event.',
            );
          }

          if (activeOnly) {
            if (accessible.length > 1) {
              throw new ConflictException({
                code: 'ACTIVE_EVENT_REVISION_EXISTS',

                message:
                  'Multiple active revision candidates were detected.',
              });
            }

            return {
              eventId,

              currentRevision:
                event.revision,

              activeRevision:
                accessible[0] ?? null,
            };
          }

          return {
            eventId,

            items:
              accessible.slice(
                (page - 1) * limit,

                page * limit,
              ),

            total:
              accessible.length,

            page,

            limit,
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
  );
}

async findRevision(
  eventId: string,

  revisionId: string,

  accountId: string,
) {
  return this.prisma.$transaction(
    async tx => {
      const {
        event,

        revision,
      } =
        await this.lockRevisionContext(
          tx,

          eventId,

          revisionId,
        );

      const access =
        await this.resolveRevisionReadAccess(
          tx,

          event,

          revision,

          accountId,
        );

      return {
        event: {
          id: event.id,

          title: event.title,

          status: event.status,

          revision: event.revision,

          startsAt: event.startsAt,

          endsAt: event.endsAt,

          registrationFrozenAt:
            event.registrationFrozenAt,
        },

        access,

        revision,
      };
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel
          .ReadCommitted,
    },
  );
}

  async createDraft(
    eventId: string,

    accountId: string,

    dto: EventMaterialRevisionDto,
  ) {
    if (
      !dto ||

      !Array.isArray(
        dto.collaboratingClubIds,
      ) ||

      dto.collaboratingClubIds.length > 100 ||

      dto.collaboratingClubIds.some(
        id =>
          typeof id !== 'string' ||

          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
      )
    ) {
      throw new BadRequestException(
        'Invalid collaborating club identifiers.',
      );
    }

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            await lockEventWithClubs(
              tx,

              eventId,

              dto.collaboratingClubIds,
            );

            const event =
              await this.loadPublishedEvent(
                tx,
                eventId,
              );

            await this.assertClubAdministrator(
              tx,
              event.clubId,
              accountId,
            );

            const now =
              await getEventTransactionTime(tx);

            this.assertRevisionAllowed(
              event,
              now,
            );

            const existing =
              await tx.eventRevision.findFirst({
                where: {
                  eventId,

                  state: {
                    in: [
                      'DRAFT',

                      'AWAITING_COLLABORATORS',

                      'PENDING_APPROVAL',
                    ],
                  },
                },

                select: {
                  id: true,
                },
              });

            if (
              existing ||

              event.registrationFrozenAt
            ) {
              throw new ConflictException({
                code: 'ACTIVE_EVENT_REVISION_EXISTS',

                message:
                  'An active material revision already exists.',

                revisionId:
                  existing?.id ??
                  null,
              });
            }

            const candidate =
              normalizeMaterialRevision(
                event,
                dto,
                now,
              );

            this.validateCandidate(
              event,
              candidate,
              now,
            );

            this.assertMaterialChange(
              event,
              candidate,
            );

            await this.assertActiveClubs(
              tx,

              [
                event.clubId,

                ...candidate.collaboratingClubIds,
              ],
            );

            await this.assertCapacity(
              tx,

              eventId,

              candidate.capacity,
            );

            const proposedRevision =
              await this.nextProposedRevision(
                tx,
                event,
              );

            const round =
              await this.nextApprovalRound(
                tx,
                event,
              );

            const snapshot =
              buildMaterialRevisionSnapshot(
                createEventProposalSnapshot(
                  event,
                ),

                candidate,

                proposedRevision,
              );

            return tx.eventRevision.create({
              data: {
                eventId,

                baseRevision:
                  event.revision,

                proposedRevision,

                round,

                snapshot,

                state: 'DRAFT',

                createdById:
                  accountId,

                collaborators: {
                  create:
                    candidate.collaboratingClubIds.map(
                      clubId => ({
                        clubId,

                        status:
                          'PENDING',
                      }),
                    ),
                },
              },

              include:
                revisionInclude,
            });
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  async updateDraft(
    eventId: string,

    revisionId: string,

    accountId: string,

    dto: EventMaterialRevisionDto,
  ) {
    if (
      !dto ||

      !Array.isArray(
        dto.collaboratingClubIds,
      ) ||

      dto.collaboratingClubIds.length > 100 ||

      dto.collaboratingClubIds.some(
        id =>
          typeof id !== 'string' ||

          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
      )
    ) {
      throw new BadRequestException(
        'Invalid collaborating club identifiers.',
      );
    }

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const {
              event,

              revision,
            } =
              await this.lockRevisionContext(
                tx,

                eventId,

                revisionId,

                dto.collaboratingClubIds,
              );

            await this.assertClubAdministrator(
              tx,
              event.clubId,
              accountId,
            );

            const now =
              await getEventTransactionTime(tx);

            this.assertRevisionAllowed(
              event,
              now,
            );

            this.assertBaseRevision(
              event,
              revision,
            );

            this.assertDraft(
              revision,
            );

            const candidate =
              normalizeMaterialRevision(
                event,
                dto,
                now,
              );

            this.validateCandidate(
              event,
              candidate,
              now,
            );

            this.assertMaterialChange(
              event,
              candidate,
            );

            await this.assertActiveClubs(
              tx,

              [
                event.clubId,

                ...candidate.collaboratingClubIds,
              ],
            );

            await this.assertCapacity(
              tx,

              eventId,

              candidate.capacity,
            );

            const snapshot =
              buildMaterialRevisionSnapshot(
                createEventProposalSnapshot(
                  event,
                ),

                candidate,

                revision.proposedRevision,
              );

            await tx.eventRevisionCollaborator.deleteMany({
              where: {
                revisionId,
              },
            });

            return tx.eventRevision.update({
              where: {
                id: revisionId,
              },

              data: {
                snapshot,

                collaborators: {
                  create:
                    candidate.collaboratingClubIds.map(
                      clubId => ({
                        clubId,

                        status:
                          'PENDING',
                      }),
                    ),
                },
              },

              include:
                revisionInclude,
            });
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  private async startApprovalRound(
    tx: Prisma.TransactionClient,

    event: PublishedEventRecord,

    revision: EventRevision,
  ) {
    const candidate =
      readMaterialRevisionSnapshot(
        revision.snapshot,

        revision.baseRevision,
      );

    const collaborators =
      await tx.eventRevisionCollaborator.findMany({
        where: {
          revisionId:
            revision.id,
        },
      });

    if (
      collaborators.some(
        item =>
          item.status !== 'ACCEPTED',
      )
    ) {
      throw new ConflictException({
        code: 'EVENT_REVISION_CONSENT_REQUIRED',

        message:
          'All candidate collaborators must accept before approval begins.',
      });
    }

    const expectedClubIds =
      [...candidate.collaboratingClubIds]
        .sort();

    const actualClubIds =
      collaborators
        .map(item => item.clubId)
        .sort();

    if (
      JSON.stringify(expectedClubIds) !==
        JSON.stringify(actualClubIds)
    ) {
      throw new ConflictException({
        code: 'INVALID_EVENT_REVISION_SNAPSHOT',

        message:
          'Candidate collaboration evidence does not match the proposed participants.',
      });
    }

    const reviewers =
      await resolveRequiredEventReviewers(
        tx,

        [
          event.clubId,

          ...candidate.collaboratingClubIds,
        ],
      );

    if (
      !revision.snapshot ||

      typeof revision.snapshot !== 'object' ||

      Array.isArray(revision.snapshot)
    ) {
      throw new ConflictException(
        'Invalid candidate approval snapshot.',
      );
    }

    const snapshot =
      revision.snapshot as Prisma.InputJsonObject;

    await tx.eventApproval.createMany({
      data: reviewers.map(
        reviewer => ({
          eventId:
            event.id,

          eventRevisionId:
            revision.id,

          revision:
            revision.proposedRevision,

          round:
            revision.round,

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

          status: 'PENDING',
        }),
      ),
    });

    const notificationTime = await getEventTransactionTime(tx);

    await notifyEventTransition(tx, {
  eventId: event.id,

  kind: 'MATERIAL_REVISION_APPROVAL_REQUESTED',

  transitionId:
    `${revision.id}:round:${revision.round}`,

  occurredAt:
    notificationTime,

  title:
    'Event revision approval required',

  body:
    'A proposed material event revision requires your review. Open the assigned approval workflow to examine the candidate changes.',

  targetReference:
    eventNotificationRevisionTarget(
      revision.id,
    ),

  accountIds:
    reviewers.flatMap(
      reviewer =>
        reviewer.reviewerAccountId
          ? [reviewer.reviewerAccountId]
          : [],
    ),

  includeDeanship:
    reviewers.some(
      reviewer =>
        reviewer.reviewerType === 'DEANSHIP',
    ),
});

    return tx.eventRevision.update({
      where: {
        id: revision.id,
      },

      data: {
        state:
          'PENDING_APPROVAL',
      },

      include:
        revisionInclude,
    });
  }

  async submitRevision(
    eventId: string,

    revisionId: string,

    accountId: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const {
              event,

              revision,
            } =
              await this.lockRevisionContext(
                tx,

                eventId,

                revisionId,
              );

            await this.assertClubAdministrator(
              tx,
              event.clubId,
              accountId,
            );

            const now =
              await getEventTransactionTime(tx);

            this.assertRevisionAllowed(
              event,
              now,
            );

            this.assertBaseRevision(
              event,
              revision,
            );

            if (
              (
                revision.state ===
                  'AWAITING_COLLABORATORS' ||

                revision.state ===
                  'PENDING_APPROVAL'
              ) &&

              event.registrationFrozenAt
            ) {
              return revision;
            }

            this.assertDraft(
              revision,
            );

            assertImmutableMaterialSnapshot(
            revision.snapshot,

            createEventProposalSnapshot(
                event,
            ),
            );

            if (
              event.registrationFrozenAt
            ) {
              throw new ConflictException({
                code: 'ACTIVE_EVENT_REVISION_EXISTS',

                message:
                  'The published event already has an active review.',
              });
            }

            const dto =
              readMaterialRevisionSnapshot(
                revision.snapshot,

                revision.baseRevision,
              );

            const candidate =
              normalizeMaterialRevision(
                event,
                dto,
                now,
              );

            this.validateCandidate(
              event,
              candidate,
              now,
            );

            this.assertMaterialChange(
              event,
              candidate,
            );

            await this.assertActiveClubs(
              tx,

              [
                event.clubId,

                ...candidate.collaboratingClubIds,
              ],
            );

            await this.assertCapacity(
              tx,

              eventId,

              candidate.capacity,
            );

            /*
             * Check reviewer availability before
             * freezing the public event.
             */
            await resolveRequiredEventReviewers(
              tx,

              [
                event.clubId,

                ...candidate.collaboratingClubIds,
              ],
            );

            /*
             * Refresh descriptive context using the
             * latest approved public event.
             *
             * Preserve candidate material values.
             */
            const snapshot =
              buildMaterialRevisionSnapshot(
                createEventProposalSnapshot(
                  event,
                ),

                candidate,

                revision.proposedRevision,
              );

            const submitted =
              await tx.eventRevision.update({
                where: {
                  id: revisionId,
                },

                data: {
                  snapshot,

                  submittedAt: now,

                  state:
                    'AWAITING_COLLABORATORS',
                },

                include:
                  revisionInclude,
              });

            await tx.event.update({
              where: {
                id: eventId,
              },

              data: {
                registrationFrozenAt:
                  now,
              },
            });

            await notifyEventTransition(tx, {
              eventId,
              kind: "MATERIAL_REVISION_SUBMITTED",
              transitionId: submitted.id,
              occurredAt: now,
              title: "Event changes under review",
              body: "A material change has been proposed for this event. New registrations are temporarily frozen while the proposal is reviewed. The existing approved event remains authoritative until a revision is applied.",
              targetReference: eventNotificationRevisionTarget(submitted.id),
              includeConfirmedParticipants: true,
            });

            if (submitted.collaborators.length > 0) {
              await notifyEventTransition(tx, {
                eventId,
                kind: "MATERIAL_REVISION_COLLABORATION_REQUESTED",
                transitionId: submitted.id,
                occurredAt: now,
                title: "Event revision collaboration requested",
                body: "Your club has been included in a proposed material event revision. An effective club administrator must review the proposed collaboration before the approval workflow can proceed.",
                targetReference: eventNotificationRevisionTarget(submitted.id),
                additionalClubAdminIds: submitted.collaborators
                  .filter(collaborator => collaborator.status === 'PENDING')
                  .map(collaborator => collaborator.clubId),
              });
            }

            if (
              submitted.collaborators.length === 0
            ) {
              return this.startApprovalRound(
                tx,

                event,

                submitted,
              );
            }

            return submitted;
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  private async promoteRevision(
  tx: Prisma.TransactionClient,

  event: PublishedEventRecord,

  revision: EventRevision,
) {
const now =
  await getEventTransactionTime(
    tx,
  );

const previousParticipatingClubIds =
  await getEventParticipatingClubIds(
    tx,
    event.id,
  );

const previousSupervisorAccountIds =
  await getEventSupervisorRecipients(
    tx,
    previousParticipatingClubIds,
  );

  this.assertRevisionAllowed(
    event,
    now,
  );

  this.assertBaseRevision(
    event,
    revision,
  );

  if (
    revision.state !==
      'PENDING_APPROVAL' ||

    !revision.submittedAt ||

    !event.registrationFrozenAt
  ) {
    throw new ConflictException({
      code: 'EVENT_REVISION_NOT_APPLICABLE',

      message:
        'The candidate is not eligible for publication.',
    });
  }

  assertImmutableMaterialSnapshot(
  revision.snapshot,

  createEventProposalSnapshot(
    event,
  ),
);

  const dto =
    readMaterialRevisionSnapshot(
      revision.snapshot,

      revision.baseRevision,
    );

  const candidate =
    normalizeMaterialRevision(
      event,

      dto,

      now,
    );

  this.validateCandidate(
    event,

    candidate,

    now,
  );

  this.assertMaterialChange(
    event,

    candidate,
  );

  await this.assertActiveClubs(
    tx,

    [
      event.clubId,

      ...candidate.collaboratingClubIds,
    ],
  );

  await this.assertCapacity(
    tx,

    event.id,

    candidate.capacity,
  );

  const collaborators =
    await tx.eventRevisionCollaborator.findMany({
      where: {
        revisionId:
          revision.id,
      },

      orderBy: {
        clubId: 'asc',
      },
    });

  if (
    collaborators.some(
      item =>
        item.status !== 'ACCEPTED' ||

        !item.acceptedById ||

        !item.decidedAt
    ) ||

    JSON.stringify(
      collaborators.map(
        item => item.clubId,
      ),
    ) !==
      JSON.stringify(
        candidate.collaboratingClubIds,
      )
  ) {
    throw new ConflictException({
      code: 'EVENT_REVISION_CONSENT_REQUIRED',

      message:
        'Complete candidate collaboration consent is required.',
    });
  }

  const approvals =
    await tx.eventApproval.findMany({
      where: {
        eventId:
          event.id,

        eventRevisionId:
          revision.id,

        round:
          revision.round,

        revision:
          revision.proposedRevision,

        supersededAt: null,
      },
    });

    if (
  approvals.some(
    approval =>
      !eventRevisionSnapshotsMatch(
        approval.proposalSnapshot,

        revision.snapshot,
      ),
  )
) {
  throw new ConflictException({
    code: 'EVENT_REVISION_APPROVAL_SNAPSHOT_MISMATCH',

    message:
      'The recorded approvals do not refer to the same material revision snapshot.',
  });
}

  const requiredReviewers =
    await resolveRequiredEventReviewers(
      tx,

      [
        event.clubId,

        ...candidate.collaboratingClubIds,
      ],
    );

  if (
    !eventReviewersMatch(
      requiredReviewers,

      approvals,
    ) ||

    approvals.some(
      approval =>
        approval.status !== 'APPROVED' ||

        !approval.reviewerAccountId ||

        !approval.decidedAt
    )
  ) {
    throw new ConflictException({
      code: 'EVENT_REVISION_APPROVAL_REQUIRED',

      message:
        'All current required reviewers must approve the candidate.',
    });
  }

  const approvalActorIds = [
  ...new Set(
    approvals.flatMap(
      approval =>
        approval.reviewerAccountId
          ? [approval.reviewerAccountId]
          : [],
    ),
  ),
].sort();

for (const actorId of approvalActorIds) {
  await this.lockActiveAccount(
    tx,

    actorId,
  );
}

const approvalActors =
  await tx.account.findMany({
    where: {
      id: {
        in: approvalActorIds,
      },
    },

    select: {
      id: true,

      role: true,

      status: true,
    },
  });

const actorsById =
  new Map(
    approvalActors.map(
      account => [
        account.id,

        account,
      ],
    ),
  );

for (const approval of approvals) {
  const actor =
    approval.reviewerAccountId
      ? actorsById.get(
          approval.reviewerAccountId,
        )
      : undefined;

  const expectedRole =
    approval.reviewerType === 'DEANSHIP'
      ? 'DEANSHIP'
      : 'SUPERVISOR';

  if (
    !actor ||

    actor.status !== 'ACTIVE' ||

    actor.role !== expectedRole
  ) {
    throw new ConflictException({
      code: 'EVENT_REVIEWERS_CHANGED',

      message:
        'A previously recorded reviewer is no longer authorized. A fresh material proposal is required.',
    });
  }
}

if (
  event.certificatesIssuedAt !== null &&
  event.issuesCertificate !==
    candidate.issuesCertificate
) {
  throw new ConflictException({
    code: 'CERTIFICATE_CONFIGURATION_LOCKED',

    message:
      'The certificate setting cannot be changed after certificate issuance.',
  });
}

const certificateConfiguration =
  event.certificatesIssuedAt === null
    ? resolveEventCertificateConfiguration(
        candidate.issuesCertificate,

        event.certificateConfiguration,
      )
    : undefined;

  /*
   * Preserve the approved pricing, eligibility
   * and registration configuration.
   *
   * Apply only explicitly permitted material
   * fields from the candidate.
   */
  await tx.event.update({
    where: {
      id: event.id,
    },

    data: {
      revision:
        revision.proposedRevision,

      approvalRound:
        revision.round,

      startsAt:
        candidate.startsAt,

      endsAt:
        candidate.endsAt,

      startDate:
        candidate.startDate,

      endDate:
        candidate.endDate,

      startTime:
        candidate.startTime,

      endTime:
        candidate.endTime,

      deliveryMode:
        candidate.deliveryMode,

      location:
        candidate.location,

      registrationDeadlineAt:
        candidate.registrationDeadlineAt,

      registrationDeadline:
        candidate.registrationDeadline,

      capacity:
        candidate.capacity,

      issuesCertificate:
        candidate.issuesCertificate,

        ...(certificateConfiguration === undefined
  ? {}
  : {
      certificateConfiguration:
        certificateConfiguration === null
          ? Prisma.DbNull
          : {
              ...certificateConfiguration,
            },
    }),

      /*
       * Preserve current online meeting link.
       * Clear it when changing delivery mode.
       */
      meetingLink:
        candidate.deliveryMode === 'ONLINE' &&
        event.deliveryMode === 'ONLINE'
          ? event.meetingLink
          : null,

      registrationFrozenAt:
        null,
    },
  });

  /*
   * Remove clubs not present in the newly
   * approved collaboration configuration.
   *
   * Historical approval snapshots and candidate
   * consent records remain preserved.
   */
  await tx.eventClub.deleteMany({
    where: {
      eventId:
        event.id,

      clubId: {
        notIn:
          candidate.collaboratingClubIds,
      },
    },
  });
  for (const collaboration of collaborators) {
    await tx.eventClub.upsert({
      where: {
        eventId_clubId: {
          eventId:
            event.id,

          clubId:
            collaboration.clubId,
        },
      },

      update: {
        status:
          'ACCEPTED',

        acceptedRevision:
          revision.proposedRevision,

        respondedByAccountId:
          collaboration.acceptedById,

        respondedAt:
          collaboration.decidedAt,

        responseNote:
          collaboration.decisionNote,
      },

      create: {
        eventId:
          event.id,

        clubId:
          collaboration.clubId,

        invitedByAccountId:
          revision.createdById,

        status:
          'ACCEPTED',

        acceptedRevision:
          revision.proposedRevision,

        respondedByAccountId:
          collaboration.acceptedById,

        respondedAt:
          collaboration.decidedAt,

        responseNote:
          collaboration.decisionNote,
      },
    });
  }




  /*
   * Refresh effective organizers against
   * the newly approved club configuration.
   */
 /*
 * Existing organizer participation is preserved.
 *
 * Only newly approved collaborating clubs
 * introduce additional organizer assignments.
 */
const previousParticipatingClubSet =
  new Set(previousParticipatingClubIds);

const newlyAddedClubIds =
  candidate.collaboratingClubIds.filter(
    clubId =>
      !previousParticipatingClubSet.has(clubId),
  );

if (newlyAddedClubIds.length > 0) {
  await this.organizers.assignOrganizers(
    tx,

    event.id,

    now,

    newlyAddedClubIds,
  );
}

  await reconcileRevisionPaymentTerms(
  tx,

  event.id,

  now,
);

 /*
 * Reconcile invitations against the newly
 * approved event and confirmed participation.
 *
 * Preserve valid credentials when possible.
 * Revoke or replace them when eligibility,
 * generation or invitation kind changes.
 */
await reconcileEventInvitations(
  tx,

  event.id,

  now,
);

  const applied = await tx.eventRevision.update({
    where: {
      id:
        revision.id,
    },

    data: {
      state:
        'APPLIED',

      resolvedAt:
        now,
    },

    include:
      revisionInclude,
  });

 await notifyEventTransition(tx, {
  eventId: event.id,

  kind: 'MATERIAL_REVISION_APPLIED',

  transitionId:
    applied.id,

  occurredAt:
    now,

  title:
    'Event changes approved',

  body:
    'The material event revision has been approved and applied. Open the event to review the updated approved details, participation status and any applicable invitation changes.',

  targetReference:
    eventNotificationRevisionTarget(
      applied.id,
    ),

  accountIds: previousSupervisorAccountIds,

administratorRecipients: [
  {
    accountId: applied.createdById,
    clubId: event.clubId,
  },
],

  additionalClubAdminIds:
    previousParticipatingClubIds,

  includeParticipatingAdmins:
    true,

  includeParticipatingSupervisors:
    true,

  includeConfirmedParticipants:
    true,

  includeDeanship:
    true,
});

 const eligibleRecipientIds =
  await getMaterialWithdrawalRecipients(
    tx,

    event.id,

    applied.id,

    now,
  );

if (eligibleRecipientIds.length > 0) {
  await notifyEventTransition(tx, {
    eventId:
      event.id,

    kind:
      'MATERIAL_CHANGE_WITHDRAWAL_AVAILABLE',

    transitionId:
      applied.id,

    occurredAt:
      now,

    title:
      'Exceptional event withdrawal available',

    body:
      'An approved material change affects your existing event registration. Open your registration to review your exceptional withdrawal entitlement, applicable deadline and full refund eligibility.',

    targetReference:
      eventNotificationRevisionTarget(
        applied.id,
      ),

    accountIds:
      eligibleRecipientIds,
  });
}
  return applied;
}

async withdrawRevision(
  eventId: string,

  revisionId: string,

  accountId: string,
) {
  return withEventTransactionRetry(
    () =>
      this.prisma.$transaction(
        async tx => {
          const {
            event,

            revision,
          } =
            await this.lockRevisionContext(
              tx,

              eventId,

              revisionId,
            );

          await this.assertClubAdministrator(
            tx,

            event.clubId,

            accountId,
          );

          if (
            revision.state === 'SUPERSEDED'
          ) {
            return {
              revision,

              alreadyWithdrawn: true,
            };
          }

          if (
            event.status !== 'PUBLISHED' ||

            event.cancelledAt ||

            event.legacyHistorical
          ) {
            throw new ConflictException({
              code: 'EVENT_REVISION_NOT_ALLOWED',

              message:
                'The published event is no longer eligible for revision changes.',
            });
          }

          this.assertBaseRevision(
            event,

            revision,
          );

          if (
            revision.state !== 'DRAFT' &&

            revision.state !==
              'AWAITING_COLLABORATORS' &&

            revision.state !==
              'PENDING_APPROVAL'
          ) {
            throw new ConflictException({
              code: 'EVENT_REVISION_ALREADY_RESOLVED',

              message:
                'A resolved revision cannot be withdrawn.',
            });
          }

          const now =
            await getEventTransactionTime(
              tx,
            );

          await supersedeEventApprovalRound(
            tx,

            eventId,

            revision.round,

            now,
          );

          const withdrawn =
            await tx.eventRevision.update({
              where: {
                id: revisionId,
              },

              data: {
                state: 'SUPERSEDED',

                resolvedAt: now,

                note:
                  'Material revision withdrawn by the primary organizer.',
              },

              include:
                revisionInclude,
            });

          if (
            revision.submittedAt &&

            event.registrationFrozenAt
          ) {
            await tx.event.update({
              where: {
                id: eventId,
              },

              data: {
                registrationFrozenAt:
                  null,
              },
            });
          }

          if (revision.submittedAt) {
            await notifyEventTransition(tx, {
              eventId,
              kind: "MATERIAL_REVISION_WITHDRAWN",
              transitionId: withdrawn.id,
              occurredAt: now,
              title: "Proposed event changes withdrawn",
              body: "The primary organizer has withdrawn the proposed material event revision. The existing approved event remains in effect.",
              targetReference: eventNotificationRevisionTarget(withdrawn.id),
              includePrimaryAdmins: true,
              includeConfirmedParticipants: true,
              additionalClubAdminIds: withdrawn.collaborators.map(collaborator => collaborator.clubId),
            });
          }

          return {
            revision: withdrawn,

            alreadyWithdrawn: false,
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
  );
}

async decideRevision(
  eventId: string,

  revisionId: string,

  accountId: string,

  decision: 'APPROVE' | 'REJECT',

  note?: string,
) {
  if (
    decision !== 'APPROVE' &&

    decision !== 'REJECT'
  ) {
    throw new BadRequestException(
      'Invalid material revision decision.',
    );
  }

  if (
    note !== undefined &&

    (
      typeof note !== 'string' ||

      note.length > 1000
    )
  ) {
    throw new BadRequestException(
      'Decision note must contain at most 1000 characters.',
    );
  }

  const normalizedNote =
    note?.trim() || null;

  if (
    decision === 'REJECT' &&

    !normalizedNote
  ) {
    throw new BadRequestException(
      'A rejection reason is required.',
    );
  }

  return withEventTransactionRetry(
    () =>
      this.prisma.$transaction(
        async tx => {
          const {
            event,

            revision,
          } =
            await this.lockRevisionContext(
              tx,

              eventId,

              revisionId,
            );

          const account =
            await this.lockActiveAccount(
              tx,

              accountId,
            );

          if (
            account.role !== 'SUPERVISOR' &&

            account.role !== 'DEANSHIP'
          ) {
            throw new ForbiddenException(
              'Only current required reviewers may decide a material revision.',
            );

          }
if (
  revision.state === 'REJECTED' &&

  decision === 'REJECT'
) {
  const originalRejection =
    await tx.eventApproval.findFirst({
      where: {
        eventId,

        eventRevisionId:
          revisionId,

        round:
          revision.round,

        revision:
          revision.proposedRevision,

        status:
          'REJECTED',

        reviewerAccountId:
          accountId,

        decidedAt: {
          not: null,
        },

        reviewerType:
          account.role === 'DEANSHIP'
            ? 'DEANSHIP'
            : 'SUPERVISOR',
      },
    });

  if (
    originalRejection
  ) {
    await this.resolveRevisionReadAccess(
      tx,

      event,

      revision,

      accountId,
    );

    return {
      revision,

      alreadyDecided: true,
    };
  }
}


          const dto =
            readMaterialRevisionSnapshot(
              revision.snapshot,

              revision.baseRevision,
            );

          const requiredReviewers =
            await resolveRequiredEventReviewers(
              tx,

              [
                event.clubId,

                ...dto.collaboratingClubIds,
              ],
            );

          const requiredReviewer =
            requiredReviewers.find(
              reviewer =>
                account.role === 'DEANSHIP'
                  ? reviewer.reviewerType ===
                    'DEANSHIP'
                  : reviewer.reviewerType ===
                    'SUPERVISOR' &&

                    reviewer.reviewerAccountId ===
                      accountId,
            );

          if (
            !requiredReviewer
          ) {
            throw new ForbiddenException(
              'You are not a current required reviewer for this candidate.',
            );
          }

          const approvals =
            await tx.eventApproval.findMany({
              where: {
                eventId,

                eventRevisionId:
                  revisionId,

                round:
                  revision.round,

                revision:
                  revision.proposedRevision,

                supersededAt: null,
              },
            });


            if (
            approvals.some(
                item =>
                !eventRevisionSnapshotsMatch(
                    item.proposalSnapshot,

                    revision.snapshot,
                ),
            )
            ) {
            throw new ConflictException({
                code: 'EVENT_REVISION_APPROVAL_SNAPSHOT_MISMATCH',

                message:
                'The approval round no longer matches the stored candidate.',
            });
            }

          const approval =
            approvals.find(
              item =>
                item.reviewerKey ===
                  requiredReviewer.reviewerKey,
            );

          const targetStatus =
            decision === 'APPROVE'
              ? 'APPROVED'
              : 'REJECTED';

          /*
           * Repeated decisions preserve
           * the original evidence.
           */
          if (
            approval &&

            approval.status ===
              targetStatus &&

            approval.reviewerAccountId ===
              accountId &&

            approval.decidedAt
          ) {
            return {
              revision,

              alreadyDecided:
                true,
            };
          }

          const now =
            await getEventTransactionTime(
              tx,
            );

          this.assertRevisionAllowed(
            event,

            now,
          );

          this.assertBaseRevision(
            event,

            revision,
          );

          if (
            revision.state !==
              'PENDING_APPROVAL' ||

            !event.registrationFrozenAt ||

            !revision.submittedAt
          ) {
            throw new ConflictException({
              code: 'EVENT_REVISION_NOT_REVIEWABLE',

              message:
                'This material revision is no longer awaiting approval.',
            });
          }

          if (
            !eventReviewersMatch(
              requiredReviewers,

              approvals,
            )
          ) {
            throw new ConflictException({
              code: 'EVENT_REVIEWERS_CHANGED',

              message:
                'Required reviewers changed. A fresh approval round is required.',
            });
          }

          if (
            !approval ||

            approval.status !==
              'PENDING'
          ) {
            throw new ConflictException({
              code: 'EVENT_REVISION_ALREADY_DECIDED',

              message:
                'This reviewer has already made a decision.',
            });
          }

          await tx.eventApproval.update({
            where: {
              id:
                approval.id,
            },

            data: {
              status:
                targetStatus,

              reviewerAccountId:
                accountId,

              note:
                normalizedNote,

              decidedAt:
                now,
            },
          });

          if (
            decision === 'REJECT'
          ) {
            await supersedeEventApprovalRound(
              tx,

              eventId,

              revision.round,

              now,
            );

            const rejected =
              await tx.eventRevision.update({
                where: {
                  id:
                    revisionId,
                },

                data: {
                  state:
                    'REJECTED',

                  resolvedAt:
                    now,

                  note:
                    normalizedNote,
                },

                include:
                  revisionInclude,
              });

            await tx.event.update({
              where: {
                id:
                  eventId,
              },

              data: {
                registrationFrozenAt:
                  null,
              },
            });

            await notifyEventTransition(tx, {
              eventId,
              kind: "MATERIAL_REVISION_REJECTED",
              transitionId: rejected.id,
              occurredAt: now,
              title: "Proposed event changes rejected",
              body: "The proposed material event revision has been rejected. The existing approved event remains in effect, and the temporary registration freeze has been removed.",
              targetReference: eventNotificationRevisionTarget(rejected.id),
             administratorRecipients: [
  {
    accountId: rejected.createdById,
    clubId: event.clubId,
  },
],
              includePrimaryAdmins: true,
              includeConfirmedParticipants: true,
              additionalClubAdminIds: rejected.collaborators.map(collaborator => collaborator.clubId),
            });

            return {
              revision:
                rejected,

              alreadyDecided:
                false,
            };
          }

          const pendingApprovals =
            await tx.eventApproval.count({
              where: {
                eventId,

                eventRevisionId:
                  revisionId,

                round:
                  revision.round,

                supersededAt: null,

                status: {
                  not:
                    'APPROVED',
                },
              },
            });

          if (
            pendingApprovals > 0
          ) {
            return {
              revision:
                await this.loadRevision(
                  tx,

                  eventId,

                  revisionId,
                ),

              alreadyDecided:
                false,
            };
          }

          const applied =
            await this.promoteRevision(
              tx,

              event,

              revision,
            );

          return {
            revision:
              applied,

            alreadyDecided:
              false,
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel
              .ReadCommitted,
        },
      ),
  );
}

  async decideCollaboration(
    eventId: string,

    revisionId: string,

    clubId: string,

    accountId: string,

    decision: 'ACCEPT' | 'DECLINE',
    note?: string,


  ) {
    if (
      decision !== 'ACCEPT' &&

      decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Invalid candidate collaboration decision.',
      );
    }

    if (
  note !== undefined &&

  (
    typeof note !== 'string' ||

    note.length > 1000
  )
) {
  throw new BadRequestException(
    'Collaboration decision note must contain at most 1000 characters.',
  );
}

const normalizedNote =
  note?.trim() || null;

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const {
              event,

              revision,
            } =
              await this.lockRevisionContext(
                tx,

                eventId,

                revisionId,
              );

            const collaboration =
              revision.collaborators.find(
                item =>
                  item.clubId === clubId,
              );

            if (!collaboration) {
              throw new NotFoundException(
                'Candidate collaboration invitation not found.',
              );
            }

            await this.assertClubAdministrator(
              tx,

              clubId,

              accountId,
            );

            const now =
              await getEventTransactionTime(tx);

            this.assertRevisionAllowed(
              event,
              now,
            );

            this.assertBaseRevision(
              event,
              revision,
            );

            const targetStatus =
              decision === 'ACCEPT'
                ? 'ACCEPTED'
                : 'DECLINED';

            if (
              collaboration.status ===
                targetStatus &&

              collaboration.decidedAt
            ) {
              return revision;
            }

            if (
              revision.state !==
                'AWAITING_COLLABORATORS' ||

              !revision.submittedAt ||

              !event.registrationFrozenAt ||

              collaboration.status !==
                'PENDING'
            ) {
              throw new ConflictException({
                code: 'EVENT_REVISION_CONSENT_NOT_ALLOWED',

                message:
                  'This candidate invitation cannot currently be answered.',
              });
            }

            await tx.eventRevisionCollaborator.update({
              where: {
                id:
                  collaboration.id,
              },

              data: {
                status:
                  targetStatus,

                acceptedById:
                  accountId,

                decidedAt:
                  now,

                  decisionNote:
                  normalizedNote,
              },
            });

            /*
             * Declining required participation
             * rejects the proposed revision.
             *
             * The existing approved event remains
             * unchanged and resumes normal operation.
             */
            if (decision === 'DECLINE') {
              const rejected =
                await tx.eventRevision.update({
                  where: {
                    id: revisionId,
                  },

                  data: {
                    state:
                      'REJECTED',

                    resolvedAt:
                      now,

                    note:
                      'A proposed collaborating club declined participation.',
                  },

                  include:
                    revisionInclude,
                });

              await tx.event.update({
                where: {
                  id: eventId,
                },

                data: {
                  registrationFrozenAt:
                    null,
                },
              });

              await notifyEventTransition(tx, {
                eventId,
                kind: "MATERIAL_REVISION_REJECTED",
                transitionId: rejected.id,
                occurredAt: now,
                title: "Proposed event changes rejected",
                body: "A proposed collaborating club declined participation in the material revision. The existing approved event remains in effect, and the temporary registration freeze has been removed.",
                targetReference: eventNotificationRevisionTarget(rejected.id),
               administratorRecipients: [
  {
    accountId: rejected.createdById,
    clubId: event.clubId,
  },
],
                includePrimaryAdmins: true,
                includeConfirmedParticipants: true,
                additionalClubAdminIds: rejected.collaborators.map(collaborator => collaborator.clubId),
              });

              return rejected;
            }

            const outstanding =
              await tx.eventRevisionCollaborator.count({
                where: {
                  revisionId,

                  status: {
                    not:
                      'ACCEPTED',
                  },
                },
              });

            if (
              outstanding > 0
            ) {
              return this.loadRevision(
                tx,

                eventId,

                revisionId,
              );
            }

            const dto =
              readMaterialRevisionSnapshot(
                revision.snapshot,

                revision.baseRevision,
              );

            const candidate =
              normalizeMaterialRevision(
                event,
                dto,
                now,
              );

            this.validateCandidate(
              event,
              candidate,
              now,
            );

            await this.assertCapacity(
              tx,

              eventId,

              candidate.capacity,
            );

            return this.startApprovalRound(
              tx,

              event,

              revision,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }
}
