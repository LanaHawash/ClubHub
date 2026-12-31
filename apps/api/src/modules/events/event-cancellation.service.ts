import { notifyEventTransition } from '../../shared/events/event-transition-notifications';
import { eventNotificationCancellationTarget } from '../../shared/events/event-notification-targets';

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

import type {
  Event,
} from '../../generated/prisma/client';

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
  EventCancellationSettlementService,
} from './event-cancellation-settlement.service';

@Injectable()
export class EventCancellationService {
  constructor(
    private readonly prisma:
      PrismaService,

    private readonly adminAssignments:
      ClubAdminAssignmentsService,

    private readonly settlement:
      EventCancellationSettlementService,
  ) {}

  private normalizeReason(
    reason: string,
  ): string {
    if (
      typeof reason !== 'string' ||
      !reason.trim() ||
      reason.length > 1000
    ) {
      throw new BadRequestException(
        'A cancellation reason of at most 1000 characters is required.',
      );
    }

    return reason.trim();
  }

  private normalizeNote(
    note?: string,
  ): string | null {
    if (note === undefined) {
      return null;
    }

    if (
      typeof note !== 'string' ||
      note.length > 1000
    ) {
      throw new BadRequestException(
        'Decision note must contain at most 1000 characters.',
      );
    }

    return note.trim() || null;
  }

  private async loadEvent(
    tx: Prisma.TransactionClient,

    eventId: string,
  ) {
    await lockEventWithClubs(
      tx,
      eventId,
    );

    const event =
      await tx.event.findUnique({
        where: {
          id: eventId,
        },
      });

    if (!event) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    return event;
  }

  private assertCancellable(
    event: Event,

    now: Date,
  ) {
    if (
      event.status !== 'PUBLISHED' ||
      event.cancelledAt ||
      event.legacyHistorical ||
      !event.startsAt
    ) {
      throw new ConflictException({
        code: 'EVENT_CANCELLATION_NOT_ALLOWED',

        message:
          'The event is not eligible for cancellation.',
      });
    }

    const conclusion =
      event.endsAt ?? event.startsAt;

    if (now >= conclusion) {
      throw new ConflictException({
        code: 'EVENT_ALREADY_CONCLUDED',

        message:
          'The event has already concluded.',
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

private async assertPrimaryAdministrator(
  tx: Prisma.TransactionClient,

  event: Event,

  accountId: string,
) {
  await this.assertClubAdministrator(
    tx,
    event.clubId,
    accountId,
  );
}

private async resolveCancellationAccess(
  tx: Prisma.TransactionClient,

  event: Event,

  accountId: string,
): Promise<{
  role:
    | 'PRIMARY_ADMIN'
    | 'COLLABORATOR_ADMIN'
    | 'SUPERVISOR'
    | 'DEANSHIP';

  clubId: string | null;
}> {
  const account =
    await this.lockActiveAccount(
      tx,
      accountId,
    );

  if (account.role === 'DEANSHIP') {
    return {
      role: 'DEANSHIP',
      clubId: null,
    };
  }

  const collaborators =
    await tx.eventClub.findMany({
      where: {
        eventId: event.id,

        status: 'ACCEPTED',

        acceptedRevision:
          event.revision,
      },

      select: {
        clubId: true,
      },

      orderBy: {
        clubId: 'asc',
      },
    });

  const participatingClubIds = [
    event.clubId,

    ...collaborators.map(
      item => item.clubId,
    ),
  ];

  if (account.role === 'SUPERVISOR') {
    const supervisedClub =
      await tx.club.findFirst({
        where: {
          id: {
            in: participatingClubIds,
          },

          status: 'ACTIVE',

          supervisor: {
            accountId,
          },
        },

        select: {
          id: true,
        },

        orderBy: {
          id: 'asc',
        },
      });

    if (supervisedClub) {
      return {
        role: 'SUPERVISOR',

        clubId: supervisedClub.id,
      };
    }
  }

  if (account.role === 'STUDENT') {
    for (const clubId of participatingClubIds) {
      try {
        await this.assertClubAdministrator(
          tx,
          clubId,
          accountId,
        );

        return {
          role:
            clubId === event.clubId
              ? 'PRIMARY_ADMIN'
              : 'COLLABORATOR_ADMIN',

          clubId,
        };
      } catch (error) {
        if (
          !(error instanceof ForbiddenException)
        ) {
          throw error;
        }
      }
    }
  }

  throw new ForbiddenException(
    'You are not authorized to manage cancellation requests for this event.',
  );
}



  private async assertDeanship(
    tx: Prisma.TransactionClient,

    accountId: string,
  ) {
    const account =
      await this.lockActiveAccount(
        tx,
        accountId,
      );

    if (account.role !== 'DEANSHIP') {
      throw new ForbiddenException(
        'Only Deanship may make the final cancellation decision.',
      );
    }
  }

  private async loadRequest(
    tx: Prisma.TransactionClient,

    eventId: string,

    requestId: string,
  ) {
    const cancellationRequest =
      await tx.eventCancellationRequest.findFirst({
        where: {
          id: requestId,
          eventId,
        },
      });

    if (!cancellationRequest) {
      throw new NotFoundException(
        'Cancellation request not found.',
      );
    }

    return cancellationRequest;
  }

  /**
   * Supersede outstanding requests after actual
   * event cancellation, preserving earlier decisions.
   */
 private async supersedeRequests(
  tx: Prisma.TransactionClient,

  eventId: string,

  exceptRequestId?: string,
) {
  await tx.eventCancellationRequest.updateMany({
    where: {
      eventId,

      OR: [
        {
          status: {
            in: [
              'REQUESTED',
              'FORWARDED',
            ],
          },
        },

        {
          kind: 'RECOMMENDATION',

          status: 'DECLINED',

          organizerDecisionAt: {
            not: null,
          },

          deanshipDecisionAt: null,
        },
      ],

      ...(exceptRequestId
        ? {
            id: {
              not: exceptRequestId,
            },
          }
        : {}),
    },

    data: {
      status: 'SUPERSEDED',
    },
  });
}

 async requestCancellation(
  eventId: string,

  accountId: string,

  reason: string,
) {
  const normalizedReason =
    this.normalizeReason(reason);

  return withEventTransactionRetry(
    () =>
      this.prisma.$transaction(
        async tx => {
          const event =
            await this.loadEvent(
              tx,
              eventId,
            );

          const access =
            await this.resolveCancellationAccess(
              tx,
              event,
              accountId,
            );

          if (access.role === 'DEANSHIP') {
            throw new ForbiddenException(
              'Deanship must use the cancellation decision or direct cancellation workflow.',
            );
          }

          const now =
            await getEventTransactionTime(
              tx,
            );

          this.assertCancellable(
            event,
            now,
          );

          const kind =
            access.role === 'PRIMARY_ADMIN'
              ? 'FORMAL'
              : 'RECOMMENDATION';

          const existing =
        await tx.eventCancellationRequest.findFirst({
            where: {
            eventId,

            ...(kind === 'FORMAL'
                ? {
                    OR: [
                    {
                        kind: 'FORMAL' as const,

                        status: 'REQUESTED' as const,
                    },

                    {
                        kind: 'RECOMMENDATION' as const,

                        status: 'FORWARDED' as const,
                    },
                    ],
                }
                : {
                    kind: 'RECOMMENDATION' as const,

                    status: {
                    in: [
                        'REQUESTED' as const,
                        'FORWARDED' as const,
                    ],
                    },

                    requesterAccountId:
                    accountId,

                    requesterClubId:
                    access.clubId,
                }),
            },

            orderBy: [
            {
                createdAt: 'asc',
            },

            {
                id: 'asc',
            },
            ],
        });

          if (existing) {
            return {
              request: existing,

              existingRequest: true,
            };
          }

          const cancellationRequest =
            await tx.eventCancellationRequest.create({
              data: {
                eventId,

                requesterAccountId:
                  accountId,

                requesterClubId:
                  access.clubId,

                kind,

                reason:
                  normalizedReason,

                status: 'REQUESTED',

                createdAt: now,
              },
            });

          await notifyEventTransition(tx, {
            eventId,
            kind: kind === 'RECOMMENDATION'
              ? "CANCELLATION_RECOMMENDED"
              : "CANCELLATION_REQUESTED",
            transitionId: cancellationRequest.id,
            occurredAt: now,
            title: kind === 'RECOMMENDATION'
              ? "Event cancellation recommended"
              : "Event cancellation requested",
            body: kind === 'RECOMMENDATION'
              ? "A cancellation recommendation has been submitted for an event. Open the cancellation workflow to review it."
              : "A formal event cancellation request has been submitted for Deanship review.",
            targetReference: eventNotificationCancellationTarget(cancellationRequest.id),
            includePrimaryAdmins: kind === 'RECOMMENDATION',
            includeDeanship: true,
          });

          return {
            request:
              cancellationRequest,

            existingRequest: false,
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


    async listCancellationRequests(
  eventId: string,

  accountId: string,

  query: {
    page: number;
    limit: number;
  },
) {
  const {
    page,
    limit,
  } = query;

  if (
    !Number.isSafeInteger(page) ||

    page < 1 ||

    !Number.isSafeInteger(limit) ||

    limit < 1 ||

    limit > 100 ||

    !Number.isSafeInteger(
      (page - 1) * limit,
    )
  ) {
    throw new BadRequestException(
      'Invalid cancellation request pagination.',
    );
  }

  return this.prisma.$transaction(
    async tx => {
      const event =
        await this.loadEvent(
          tx,
          eventId,
        );

      const access =
        await this.resolveCancellationAccess(
          tx,
          event,
          accountId,
        );

      if (
        event.status !== 'PUBLISHED' &&
        event.status !== 'CANCELLED'
      ) {
        throw new NotFoundException(
          'Published event not found.',
        );
      }

      const canViewAll =
        access.role === 'PRIMARY_ADMIN' ||
        access.role === 'DEANSHIP';

      const where:
        Prisma.EventCancellationRequestWhereInput = {
          eventId,

          ...(!canViewAll
            ? {
                requesterAccountId:
                  accountId,
              }
            : {}),
        };

      const total =
        await tx.eventCancellationRequest.count({
          where,
        });

      const items =
        await tx.eventCancellationRequest.findMany({
          where,

          orderBy: [
            {
              createdAt: 'desc',
            },

            {
              id: 'desc',
            },
          ],

          skip:
            (page - 1) * limit,

          take: limit,
        });

      const now =
        await getEventTransactionTime(tx);

      const conclusion =
        event.endsAt ??
        event.startsAt;

      const cancellationAvailable =
        event.status === 'PUBLISHED' &&

        !event.cancelledAt &&

        !event.legacyHistorical &&

        conclusion !== null &&

        now < conclusion;

      return {
        event: {
          id: event.id,

          title: event.title,

          status: event.status,

          revision: event.revision,

          startsAt: event.startsAt,

          endsAt: event.endsAt,

          cancelledAt:
            event.cancelledAt,

          cancellationReason:
            event.cancellationReason,
        },

        access: access.role,

        permissions: {
          canRequestCancellation:
            cancellationAvailable &&
            access.role !== 'DEANSHIP',

          canDecideRecommendation:
            cancellationAvailable &&
            access.role === 'PRIMARY_ADMIN',

          canDecideCancellation:
            cancellationAvailable &&
            access.role === 'DEANSHIP',

          canCancelDirectly:
            cancellationAvailable &&
            access.role === 'DEANSHIP',
        },

        page,

        limit,

        total,

        items,
      };
    },

    {
      isolationLevel:
        Prisma.TransactionIsolationLevel
          .ReadCommitted,
    },
  );
}

  async decideRecommendation(
    eventId: string,

    requestId: string,

    accountId: string,

    decision: 'FORWARD' | 'DECLINE',

    note?: string,
  ) {
    if (
      decision !== 'FORWARD' &&
      decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Invalid organizer decision.',
      );
    }

    const normalizedNote =
      this.normalizeNote(note);

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,
                eventId,
              );

            await this.assertPrimaryAdministrator(
              tx,
              event,
              accountId,
            );

            const cancellationRequest =
              await this.loadRequest(
                tx,
                eventId,
                requestId,
              );

            if (
              cancellationRequest.kind !==
                'RECOMMENDATION'
            ) {
              throw new ConflictException({
                code:
                  'INVALID_CANCELLATION_REQUEST_KIND',

                message:
                  'Only recommendations may receive an organizer decision.',
              });
            }

            const targetStatus =
              decision === 'FORWARD'
                ? 'FORWARDED'
                : 'DECLINED';

           if (
            cancellationRequest.status ===
                targetStatus &&

            cancellationRequest.organizerDecisionAt &&

            !cancellationRequest.deanshipDecisionAt
            ) {
              return {
                request:
                  cancellationRequest,

                alreadyDecided: true,
              };
            }

            const now =
              await getEventTransactionTime(
                tx,
              );

            this.assertCancellable(
              event,
              now,
            );

            if (
              cancellationRequest.status !==
                'REQUESTED'
            ) {
              throw new ConflictException({
                code:
                  'CANCELLATION_REQUEST_ALREADY_DECIDED',

                message:
                  'The cancellation recommendation is no longer pending.',
              });
            }


            if (decision === 'FORWARD') {
  const existingFormalWorkflow =
    await tx.eventCancellationRequest.findFirst({
      where: {
        eventId,

        id: {
          not: requestId,
        },

        OR: [
          {
            kind: 'FORMAL',

            status: 'REQUESTED',
          },

          {
            kind: 'RECOMMENDATION',

            status: 'FORWARDED',
          },
        ],
      },

      select: {
        id: true,
      },
    });

        if (existingFormalWorkflow) {
            throw new ConflictException({
            code:
                'ACTIVE_CANCELLATION_REQUEST_EXISTS',

            message:
                'An active formal cancellation request already exists for this event.',

            requestId:
                existingFormalWorkflow.id,
            });
        }
        }

            const updated =
              await tx.eventCancellationRequest.update({
                where: {
                  id: requestId,
                },

                data: {
                  status: targetStatus,

                  organizerDecisionById:
                    accountId,

                  organizerDecisionAt:
                    now,

                  decisionNote:
                normalizedNote,

                organizerDecisionNote:
                normalizedNote,
                },
              });

            await notifyEventTransition(tx, {
              eventId,
              kind: decision === 'FORWARD'
                ? "CANCELLATION_RECOMMENDATION_FORWARDED"
                : "CANCELLATION_RECOMMENDATION_DECLINED",
              transitionId: updated.id,
              occurredAt: now,
              title: decision === 'FORWARD'
                ? "Cancellation recommendation forwarded"
                : "Cancellation recommendation declined",
              body: decision === 'FORWARD'
                ? "The primary organizer has forwarded the event cancellation recommendation to Deanship for review."
                : "The primary organizer has declined the cancellation recommendation. Deanship retains its independent cancellation authority.",
              targetReference: eventNotificationCancellationTarget(updated.id),
             accountIds: updated.requesterClubId
  ? []
  : [updated.requesterAccountId],

administratorRecipients: updated.requesterClubId
  ? [
      {
        accountId: updated.requesterAccountId,
        clubId: updated.requesterClubId,
      },
    ]
  : [],
              includeDeanship: true,
            });

            return {
              request: updated,

              alreadyDecided: false,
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

  async decideCancellation(
    eventId: string,

    requestId: string,

    accountId: string,

    decision: 'APPROVE' | 'DECLINE',

    note?: string,
  ) {
    if (
      decision !== 'APPROVE' &&
      decision !== 'DECLINE'
    ) {
      throw new BadRequestException(
        'Invalid Deanship decision.',
      );
    }

    const normalizedNote =
      this.normalizeNote(note);

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,
                eventId,
              );

            await this.assertDeanship(
              tx,
              accountId,
            );

            const cancellationRequest =
              await this.loadRequest(
                tx,
                eventId,
                requestId,
              );

            const targetStatus =
              decision === 'APPROVE'
                ? 'APPROVED'
                : 'DECLINED';

            if (
              cancellationRequest.status ===
                targetStatus &&

              cancellationRequest.deanshipDecisionAt
            ) {
              return {
                request:
                  cancellationRequest,

                event,

                alreadyDecided: true,
              };
            }

            const now =
              await getEventTransactionTime(
                tx,
              );

            this.assertCancellable(
              event,
              now,
            );

            /*
             * Deanship authority is independent
             * of an organizer's recommendation
             * decision.
             */
            const organizerDeclined =
              cancellationRequest.kind ===
                'RECOMMENDATION' &&

              cancellationRequest.status ===
                'DECLINED' &&

              cancellationRequest.organizerDecisionAt !==
                null &&

              cancellationRequest.deanshipDecisionAt ===
                null;

            if (
              cancellationRequest.status !==
                'REQUESTED' &&

              cancellationRequest.status !==
                'FORWARDED' &&

              !organizerDeclined
            ) {
              throw new ConflictException({
                code:
                  'CANCELLATION_REQUEST_ALREADY_DECIDED',

                message:
                  'The cancellation request has already been resolved.',
              });
            }

            const updated =
              await tx.eventCancellationRequest.update({
                where: {
                  id: requestId,
                },

                data: {
                  status: targetStatus,

                  deanshipDecisionById:
                    accountId,

                  deanshipDecisionAt:
                    now,

                  decisionNote:
                    normalizedNote,

                    deanshipDecisionNote:
                    normalizedNote,
                },
              });

            await notifyEventTransition(tx, {
              eventId,
              kind: decision === 'APPROVE'
                ? "CANCELLATION_REQUEST_APPROVED"
                : "CANCELLATION_REQUEST_DECLINED",
              transitionId: updated.id,
              occurredAt: now,
              title: decision === 'APPROVE'
                ? "Event cancellation approved"
                : "Event cancellation declined",
              body: decision === 'APPROVE'
                ? "Deanship has approved the event cancellation request. The event cancellation and applicable financial settlement workflow will take effect together."
                : "Deanship has declined the event cancellation request. Open the event management workflow to review its current status.",
              targetReference: eventNotificationCancellationTarget(updated.id),
              accountIds: updated.requesterClubId
  ? []
  : [updated.requesterAccountId],

administratorRecipients: updated.requesterClubId
  ? [
      {
        accountId: updated.requesterAccountId,
        clubId: updated.requesterClubId,
      },
    ]
  : [],
              includePrimaryAdmins: true,
            });

            if (decision === 'DECLINE') {
              return {
                request: updated,

                event,

                alreadyDecided: false,
              };
            }

            const settlement =
              await this.settlement.cancelUnderEventLock(
                tx,
                event,
                accountId,
                cancellationRequest.reason,
                now,
              );

            await this.supersedeRequests(
              tx,
              eventId,
              requestId,
            );

            return {
              request: updated,

              ...settlement,

              alreadyDecided: false,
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

  async cancelDirectly(
    eventId: string,

    accountId: string,

    reason: string,
  ) {
    const normalizedReason =
      this.normalizeReason(reason);

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,
                eventId,
              );

            await this.assertDeanship(
              tx,
              accountId,
            );

            if (
              event.status === 'CANCELLED'
            ) {
              return {
                event,

                alreadyCancelled: true,
              };
            }

            const now =
              await getEventTransactionTime(
                tx,
              );

            this.assertCancellable(
              event,
              now,
            );

            const result =
              await this.settlement.cancelUnderEventLock(
                tx,
                event,
                accountId,
                normalizedReason,
                now,
              );

            await this.supersedeRequests(
              tx,
              eventId,
            );

            return result;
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