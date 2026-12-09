import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
  lockEvents,

  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  resolveEventInvitationKind,
} from '../../shared/events/event-invitation-eligibility';

import {
  buildEventInvitationQrPayload,

  digestEventInvitationToken,
} from '../../shared/events/event-invitation-credentials';

import {
  digestEventInvitationShortCode,

  revealEventInvitationCredentials,
} from '../../shared/events/event-invitation-protection';

import {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';

import {
  reconcileRegistrationInvitation,
} from '../../shared/events/event-invitation-lifecycle';

const invitationRegistrationInclude = {
  event: {
    select: {
      id: true,

      title: true,

      status: true,

      revision: true,

      startsAt: true,

      endsAt: true,

      startDate: true,

      endDate: true,

      deliveryMode: true,

      registrationOpen: true,

      legacyHistorical: true,

      issuesCertificate: true,

      cancelledAt: true,

      meetingLink: true,

      location: true,

      imageUrl: true,

      club: {
        select: {
          id: true,

          name: true,
        },
      },
    },
  },
} satisfies Prisma.EventRegistrationInclude;

type InvitationRegistration =
  Prisma.EventRegistrationGetPayload<{
    include:
      typeof invitationRegistrationInclude;
  }>;

@Injectable()
export class EventInvitationsService {
  constructor(
    private readonly prisma:
      PrismaService,

    private readonly organizers:
      EventOrganizerParticipationService,
  ) {}

  private async assertActiveStudent(
    tx: Prisma.TransactionClient,

    accountId: string,
  ): Promise<void> {
    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,

          status: true,

          universityStudentId: true,
        },
      });

    if (
      !account ||

      account.role !== 'STUDENT' ||

      account.status !== 'ACTIVE' ||

      !account.universityStudentId
    ) {
      throw new ForbiddenException(
        'An active student account is required.',
      );
    }
  }

  private formatEventSummary(
    registration: InvitationRegistration,
  ) {
    const event =
      registration.event;

    /*
     * Explicit allowlist.
     *
     * Never spread the Event object because
     * it contains the private meeting link.
     */
    return {
      id: event.id,

      title: event.title,

      startsAt: event.startsAt,

      endsAt: event.endsAt,

      startDate: event.startDate,

      endDate: event.endDate,

      deliveryMode:
        event.deliveryMode,

      issuesCertificate:
        event.issuesCertificate,

      location:
        event.location,

      imageUrl:
        event.imageUrl,

      club:
        event.club,
    };
  }

  async getOwnInvitation(
    registrationId: string,

    accountId: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            await this.assertActiveStudent(
              tx,

              accountId,
            );

            const initial =
              await tx.eventRegistration.findFirst({
                where: {
                  id: registrationId,

                  accountId,
                },

                select: {
                  eventId: true,
                },
              });

            if (!initial) {
              throw new NotFoundException(
                'Invitation not found.',
              );
            }

            await lockEventWithClubs(
              tx,

              initial.eventId,
            );

            await this.organizers
              .synchronizeOrganizers(
                tx,

                initial.eventId,
              );

            await tx.$queryRaw<
              { id: string }[]
            >`
              SELECT "id"
              FROM "Account"
              WHERE "id" = ${accountId}::uuid
              FOR UPDATE
            `;

            await this.assertActiveStudent(
              tx,

              accountId,
            );

            const registration =
              await tx.eventRegistration.findFirst({
                where: {
                  id: registrationId,

                  accountId,
                },

                include:
                  invitationRegistrationInclude,
              });

            if (!registration) {
              return null;
            }

            const event =
              registration.event;

            const kind =
              resolveEventInvitationKind(
                event,

                registration,
              );

            if (
              !kind ||

              registration.registeredRevision === null ||

              registration.confirmedAt === null
            ) {
              return null;
            }

            const invitation =
  await reconcileRegistrationInvitation(
    tx,

    registration.id,

    await getEventTransactionTime(tx),
  );

if (
  !invitation ||

  invitation.revokedAt !== null ||

  invitation.eventId !== event.id ||

  invitation.registrationId !==
    registration.id ||

  invitation.generation !==
    registration.generation ||

  invitation.revision !==
    event.revision ||

  invitation.kind !== kind
) {
  return null;
}

            const base = {
              invitationId:
                invitation.id,

              registrationId:
                registration.id,

              generation:
                registration.generation,

              revision:
                invitation.revision,

              participationType:
                registration.participationType,

              issuedAt:
                invitation.issuedAt,

              event:
                this.formatEventSummary(
                  registration,
                ),
            };

            if (
              invitation.kind === 'ONLINE'
            ) {
              return {
                ...base,

                kind:
                  'ONLINE' as const,

                ready:
                  Boolean(
                    event.meetingLink,
                  ),

                meetingLink:
                  event.meetingLink,

                qrPayload: null,

                shortCode: null,
              };
            }

            if (
              !invitation.opaqueToken ||

              !invitation.tokenDigest ||

              !invitation.shortCode
            ) {
              throw new ServiceUnavailableException(
                'Invitation credentials are unavailable.',
              );
            }

            try {
              const credentials =
                revealEventInvitationCredentials(
                  invitation.opaqueToken,

                  {
                    eventId:
                      event.id,

                    registrationId:
                      registration.id,

                    generation:
                      registration.generation,
                  },
                );

              if (
                digestEventInvitationToken(
                  credentials.opaqueToken,
                ) !== invitation.tokenDigest ||

                digestEventInvitationShortCode(
                  event.id,

                  credentials.shortCode,
                ) !== invitation.shortCode
              ) {
                throw new Error(
                  'Invitation credential integrity mismatch.',
                );
              }

              return {
                ...base,

                kind:
                  'QR' as const,

                ready: true,

                meetingLink: null,

                qrPayload:
                  buildEventInvitationQrPayload(
                    credentials.opaqueToken,
                  ),

                shortCode:
                  credentials.shortCode,
              };
            } catch {
              /*
               * Never expose cryptographic internals
               * or stored credentials in an exception.
               */
              throw new ServiceUnavailableException(
                'Invitation credentials are unavailable.',
              );
            }
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    ).then(result => {
      /*
       * Throw outside the transaction so organizer
       * revocations are not rolled back by a 404.
       */
      if (!result) {
        throw new NotFoundException(
          'Invitation not found.',
        );
      }

      return result;
    });
  }

  async listOwnInvitations(
    accountId: string,
  ) {
    await this.assertActiveStudent(
      this.prisma,

      accountId,
    );

    await this.organizers
      .synchronizeUpcomingEventsForStudent(
        this.prisma,

        accountId,
      );

    return withEventTransactionRetry(() => this.prisma.$transaction(
      async tx => {
        await this.assertActiveStudent(
          tx,

          accountId,
        );

        const readRegistrations = () =>
          tx.eventRegistration.findMany({
            where: {
              accountId,

              status: 'CONFIRMED',

              registeredRevision: {
                not: null,
              },

              confirmedAt: {
                not: null,
              },

              event: {
                status: 'PUBLISHED',

                cancelledAt: null,

                legacyHistorical: false,

                registrationOpen: true,
              },
            },

            include: {
              ...invitationRegistrationInclude,

              invitations: {
                where: {
                  revokedAt: null,
                },

                select: {
                  id: true,

                  kind: true,

                  generation: true,

                  revision: true,

                  issuedAt: true,
                },
              },
            },

            orderBy: [
              {
                registeredAt: 'desc',
              },

              {
                id: 'asc',
              },
            ],
          });

        let registrations = await readRegistrations();
        function currentInvitation(registration: typeof registrations[number]) {
          const kind = resolveEventInvitationKind(registration.event, registration);
          return registration.invitations.find(
            invitation => invitation.generation === registration.generation &&
              invitation.revision === registration.event.revision &&
              invitation.kind === kind,
          );
        }

        const missing = registrations.filter(
          registration => resolveEventInvitationKind(registration.event, registration) &&
            !currentInvitation(registration),
        );
        if (missing.length) {
          await lockEvents(tx, missing.map(registration => registration.eventId));
          await this.assertActiveStudent(tx, accountId);
          const now = await getEventTransactionTime(tx);
          const repairIds = new Set(missing.map(registration => registration.id));
          registrations = await readRegistrations();
          for (const registration of registrations) {
            if (repairIds.has(registration.id) &&
              resolveEventInvitationKind(registration.event, registration) &&
              !currentInvitation(registration)) {
              const invitation = await reconcileRegistrationInvitation(tx, registration.id, now);
              if (invitation) registration.invitations.push(invitation);
            }
          }
        }

        const items =
          registrations.flatMap(
            registration => {
              const event = registration.event;
              const kind = resolveEventInvitationKind(event, registration);
              const invitation = currentInvitation(registration);

              if (!kind || !invitation) {
                return [];
              }

              return [
                {
                  invitationId:
                    invitation.id,

                  registrationId:
                    registration.id,

                  generation:
                    registration.generation,

                  participationType:
                    registration.participationType,

                  kind,

                  issuedAt:
                    invitation.issuedAt,

                  ready:
                    kind === 'QR' ||
                    Boolean(
                      event.meetingLink,
                    ),

                  event:
                    this.formatEventSummary(
                      registration,
                    ),
                },
              ];
            },
          );

        return {
          items,

          total:
            items.length,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .ReadCommitted,
      },
    ));
  }

  /**
   * Repair an eligible registration's invitation
   * under the existing event lock.
   *
   * Internal use only; no public issuance endpoint.
   */
  async reconcileUnderEventLock(
    tx: Prisma.TransactionClient,

    registrationId: string,
  ) {
    const now =
      await getEventTransactionTime(
        tx,
      );

    return reconcileRegistrationInvitation(
      tx,

      registrationId,

      now,
    );
  }
}