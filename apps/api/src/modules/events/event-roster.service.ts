import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  ClubAdminAssignmentsService,
} from '../clubs/club-admin-assignments.service';

import {
  buildRosterCsv,
} from '../../shared/events/event-roster-csv';

import {
  EventOrganizerParticipationService,
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import {
  lockEventWithClubs,
} from '../../shared/events/event-lock';

import {
  getEventCapacity,
} from '../../shared/events/event-capacity';

import {
  EventRosterQueryDto,
} from './dto/event-registration-query.dto';

type RosterAccess =
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP';

@Injectable()
export class EventRosterService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,

    private readonly organizerParticipation:
      EventOrganizerParticipationService,
  ) {}

  private async resolveAccess(
    tx: Prisma.TransactionClient,

    accountId: string,

    primaryClubId: string,

    participatingClubIds: string[],
  ): Promise<RosterAccess> {
    const account =
      await tx.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,
          status: true,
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

    if (account.role === 'DEANSHIP') {
      return 'DEANSHIP';
    }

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
        });

      if (supervisedClub) {
        return 'SUPERVISOR';
      }
    }

    if (account.role === 'STUDENT') {
      const orderedClubIds = [
        primaryClubId,

        ...participatingClubIds.filter(
          id => id !== primaryClubId,
        ),
      ];

      for (const clubId of orderedClubIds) {
        try {
          await this.clubAdminAssignments
            .assertCanManageClub(
              clubId,

              accountId,

              tx,
            );

          return clubId === primaryClubId
            ? 'PRIMARY_ADMIN'
            : 'COLLABORATOR_ADMIN';

        } catch (error) {
          if (!(error instanceof ForbiddenException)) {
            throw error;
          }
        }
      }
    }

    throw new ForbiddenException(
      'You are not authorized to access this event roster.',
    );
  }

  
    async findRoster(
  eventId: string,

  accountId: string,

  query: EventRosterQueryDto,

  exportAll = false,
){
    return this.prisma.$transaction(
      async tx => {
        await lockEventWithClubs(
          tx,

          eventId,
        );

        const event =
          await tx.event.findUnique({
            where: {
              id: eventId,
            },

            select: {
              id: true,

              title: true,

              clubId: true,

              revision: true,

              status: true,

              capacity: true,

              collaborators: {
                select: {
                  clubId: true,

                  status: true,

                  acceptedRevision: true,
                },
              },
            },
          });

        if (
          !event ||

          (
            event.status !== 'PUBLISHED' &&

            event.status !== 'CANCELLED'
          )
        ) {
          throw new NotFoundException(
            'Published event not found.',
          );
        }

        const participatingClubIds =
          getParticipatingEventClubIds(
            event,
          );

        const access =
          await this.resolveAccess(
            tx,

            accountId,

            event.clubId,

            participatingClubIds,
          );

        await this.organizerParticipation
          .synchronizeOrganizers(
            tx,

            eventId,
          );

        const canViewFinancialDetails =
          access === 'PRIMARY_ADMIN';

        const page = query.page ?? 1;

        const limit = query.limit ?? 20;

        const search =
          query.search?.trim();

        const where:
          Prisma.EventRegistrationWhereInput = {
            eventId,

            ...(query.status
              ? {
                  status: query.status,
                }
              : {}),

            ...(query.participationType
              ? {
                  participationType:
                    query.participationType,
                }
              : {}),

            ...(search
              ? {
                  account: {
                    universityStudent: {
                      is: {
                        OR: [
                          {
                            fullName: {
                              contains: search,

                              mode: 'insensitive',
                            },
                          },

                          {
                            universityId: {
                              contains: search,

                              mode: 'insensitive',
                            },
                          },
                        ],
                      },
                    },
                  },
                }
              : {}),
          };

        const total =
          await tx.eventRegistration.count({
            where,
          });

        const registrations =
          await tx.eventRegistration.findMany({
            where,

            select: {
              id: true,

              generation: true,

              participationType: true,

              status: true,

              paymentStatus: true,

              amountDue: true,

              currency: true,

              quotedTier: true,

              registeredAt: true,

              confirmedAt: true,

              cancelledAt: true,

              endReason: true,

              account: {
                select: {
                  universityStudent: {
                    select: {
                      fullName: true,

                      universityId: true,

                      major: {
                        select: {
                          id: true,

                          name: true,
                        },
                      },
                    },
                  },
                },
              },
            },

            orderBy: [
              {
                registeredAt: 'asc',
              },

              {
                id: 'asc',
              },
            ],

            ...(exportAll
  ? {}
        : {
            skip: (page - 1) * limit,

            take: limit,
            }),
          });

        const capacity =
          await getEventCapacity(
            tx,

            eventId,

            event.capacity,
          );

        const confirmedOrganizerCount =
          await tx.eventRegistration.count({
            where: {
              eventId,

              participationType: 'ORGANIZER',

              status: 'CONFIRMED',
            },
          });

        const pendingAttendeeCount =
          await tx.eventRegistration.count({
            where: {
              eventId,

              participationType: 'ATTENDEE',

              status: 'PENDING_PAYMENT',
            },
          });

        const items =
          registrations.map(row => ({
            id: row.id,

            participationType:
              row.participationType,

            status:
              row.status,

            paymentStatus:
              row.paymentStatus,

            registeredAt:
              row.registeredAt.toISOString(),

            confirmedAt:
              row.confirmedAt?.toISOString() ??
              null,

            cancelledAt:
              row.cancelledAt?.toISOString() ??
              null,

            endReason:
              row.endReason,

            student:
              row.account.universityStudent,

            ...(canViewFinancialDetails
              ? {
                  generation:
                    row.generation,

                  tier:
                    row.quotedTier,

                  amountDue:
                    row.amountDue.toFixed(2),

                  currency:
                    row.currency,
                }
              : {}),
          }));

        return {
          eventId,

          access,

          canViewFinancialDetails,

          summary: {
            capacity:
              capacity.capacity,

            confirmedAttendeeCount:
              capacity.confirmedAttendeeCount,

            remainingSeats:
              capacity.remainingSeats,

            confirmedOrganizerCount,

            pendingAttendeeCount,

            totalConfirmedParticipants:
              capacity.confirmedAttendeeCount +
              confirmedOrganizerCount,
          },

          items,

          total,

          page,

          limit,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

async exportRosterCsv(
  eventId: string,

  accountId: string,

  query: EventRosterQueryDto,
) {
  const roster = await this.findRoster(
    eventId,

    accountId,

    query,

    true,
  );

  const headers = [
    'Student Name',

    'University ID',

    'Major',

    'Participation Type',

    'Registration Status',

    'Payment Status',

    'Registered At',

    'Confirmed At',
  ];

  if (roster.canViewFinancialDetails) {
    headers.push(
      'Tier',

      'Amount Due',

      'Currency',
    );
  }

  const rows = roster.items.map(item => {
    const row: (
      string | number | null | undefined
    )[] = [
      item.student?.fullName,

      item.student?.universityId,

      item.student?.major.name,

      item.participationType,

      item.status,

      item.paymentStatus,

      item.registeredAt,

      item.confirmedAt,
    ];

    if (roster.canViewFinancialDetails) {
      row.push(
        item.tier,

        item.amountDue,

        item.currency,
      );
    }

    return row;
  });

  return buildRosterCsv(
    headers,

    rows,
  );
}



}