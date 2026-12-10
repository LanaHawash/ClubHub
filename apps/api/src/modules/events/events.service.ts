import {
  BadRequestException,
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
  calculateEventCapacity,
} from '../../shared/events/event-capacity';

import {
  PublicEventQueryDto,
} from './dto/public-event-query.dto';

import {
  parseEventDate,
} from './event-time';

import {
  getPublicEventPeriod,

  getEventRegistrationState,

  upcomingEventWhere,

  pastEventWhere,

  publicEventVisibilityWhere,
} from './event-public-state';

const publicEventSelect = {
  id: true,

  title: true,

  description: true,

  category: true,

  status: true,

  clubId: true,

  revision: true,

  legacyHistorical: true,

  startDate: true,

  endDate: true,

  startTime: true,

  endTime: true,

  startsAt: true,

  endsAt: true,

  location: true,

  deliveryMode: true,

  imageUrl: true,

  sourceUrl: true,

  registrationOpen: true,

  registrationDeadline: true,

  registrationDeadlineAt: true,

  registrationFrozenAt: true,

  cancelledAt: true,

  eligibility: true,

  capacity: true,

  _count: {
  select: {
    registrations: {
      where: {
        participationType: 'ATTENDEE',

        status: 'CONFIRMED',
      },
    },
  },
},

  isFree: true,

  memberFee: true,

  nonMemberFee: true,

  currency: true,

  issuesCertificate: true,

  publishedAt: true,

  createdAt: true,

  updatedAt: true,

  club: {
    select: {
      id: true,

      name: true,

      logoUrl: true,

      classification: true,
    },
  },

  collaborators: {
    where: {
      status: 'ACCEPTED',
    },

    select: {
      acceptedRevision: true,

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
    select: {
      faculty: {
        select: {
          id: true,

          name: true,
        },
      },
    },
  },

  eligibleMajors: {
    select: {
      major: {
        select: {
          id: true,

          name: true,
        },
      },
    },
  },
} satisfies Prisma.EventSelect;

type PublicEventRecord =
  Prisma.EventGetPayload<{
    select: typeof publicEventSelect;
  }>;

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private formatPublicEvent(
    event: PublicEventRecord,

    now: Date,
  ) {
    const {
  revision,

  legacyHistorical: _legacyHistorical,

  registrationFrozenAt,

  cancelledAt: _cancelledAt,

  _count,

  collaborators,

  eligibleFaculties,

  eligibleMajors,

  ...content
} = event;


const capacity =
  calculateEventCapacity(
    event.capacity,

    _count.registrations,
  );

    return {
      ...content,

      startDate:
        event.startDate
          ?.toISOString()
          .slice(0, 10) ??
        null,

      endDate:
        event.endDate
          ?.toISOString()
          .slice(0, 10) ??
        null,

      registrationDeadline:
        event.registrationDeadline
          ?.toISOString()
          .slice(0, 10) ??
        null,

      collaborators:
        collaborators
          .filter(
            item =>
              item.acceptedRevision ===
                revision,
          )
          .map(
            item => item.club,
          ),

      eligibleFaculties:
        eligibleFaculties.map(
          item => item.faculty,
        ),

      eligibleMajors:
        eligibleMajors.map(
          item => item.major,
        ),

      memberFee:
        event.memberFee.toFixed(2),

      nonMemberFee:
        event.nonMemberFee.toFixed(2),

      period:
        getPublicEventPeriod(
          event,
          now,
        ),

     registrationState:
  getEventRegistrationState(
    event,

    now,

    capacity.isFull,
  ),

confirmedAttendeeCount:
  capacity.confirmedAttendeeCount,

remainingSeats:
  capacity.remainingSeats,

seatsLeft:
  capacity.remainingSeats,

frozen:
  registrationFrozenAt !== null,
    };
  }

  async findAll(
    input?: string | PublicEventQueryDto,
  ) {
    const query: PublicEventQueryDto =
      typeof input === 'string'
        ? {
            period:
              input as PublicEventQueryDto['period'],
          }
        : input ?? {};

    const now = new Date();

    if (
      query.period &&

      ![
        'upcoming',

        'past',

        'all',
      ].includes(query.period)
    ) {
      throw new BadRequestException(
        'Invalid event period.',
      );
    }

    if (
      (query.page === undefined) !==
      (query.limit === undefined)
    ) {
      throw new BadRequestException(
        'Page and limit must be supplied together.',
      );
    }

    const from = query.from
      ? parseEventDate(
          query.from,

          'from',
        )
      : undefined;

    const to = query.to
      ? parseEventDate(
          query.to,

          'to',
        )
      : undefined;

    if (
      from &&

      to &&

      from > to
    ) {
      throw new BadRequestException(
        'The from date cannot be after the to date.',
      );
    }

    const filters: Prisma.EventWhereInput[] = [
      publicEventVisibilityWhere(now),
    ];

    if (query.period === 'upcoming') {
      filters.push(
        upcomingEventWhere(now),
      );
    }

    if (query.period === 'past') {
      filters.push(
        pastEventWhere(now),
      );
    }

    if (query.category) {
      filters.push({
        category:
          query.category,
      });
    }

    if (query.clubId) {
      filters.push({
        OR: [
          {
            clubId:
              query.clubId,
          },

          {
            collaborators: {
              some: {
                clubId:
                  query.clubId,

                status:
                  'ACCEPTED',
              },
            },
          },
        ],
      });
    }

    if (from || to) {
      filters.push({
        startDate: {
          ...(from
            ? {
                gte: from,
              }
            : {}),

          ...(to
            ? {
                lte: to,
              }
            : {}),
        },
      });
    }

    const events =
      await this.prisma.event.findMany({
        where: {
          AND: filters,
        },

        select:
          publicEventSelect,
      });

    const visible = events
      .filter(event => {
        if (!query.clubId) {
          return true;
        }

        return (
          event.clubId ===
            query.clubId ||

          event.collaborators.some(
            item =>
              item.club.id ===
                query.clubId &&

              item.acceptedRevision ===
                event.revision,
          )
        );
      })
      .sort((a, b) => {
        const aTime =
          a.startsAt?.getTime() ??
          a.startDate?.getTime() ??
          0;

        const bTime =
          b.startsAt?.getTime() ??
          b.startDate?.getTime() ??
          0;

        const difference =
          query.period === 'upcoming'
            ? aTime - bTime
            : bTime - aTime;

        return (
          difference ||

          a.id.localeCompare(b.id)
        );
      });

    const paginated =
      query.page !== undefined &&

      query.limit !== undefined

        ? visible.slice(
            (query.page - 1) *
              query.limit,

            query.page *
              query.limit,
          )

        : visible;

    return paginated.map(event =>
      this.formatPublicEvent(
        event,

        now,
      ),
    );
  }

  async findOne(id: string) {
    const now = new Date();

    const event =
      await this.prisma.event.findFirst({
        where: {
          id,

          ...publicEventVisibilityWhere(
            now,
          ),
        },

        select:
          publicEventSelect,
      });

    if (!event) {
      throw new NotFoundException(
        'Event not found',
      );
    }

    return this.formatPublicEvent(
      event,

      now,
    );
  }

async getAvailability(eventId: string) {
  const event =
    await this.findOne(eventId);

  return {
    capacity:
      event.capacity,

    confirmedAttendeeCount:
      event.confirmedAttendeeCount,

    remainingSeats:
      event.remainingSeats,

    registrationState:
      event.registrationState,

    frozen:
      event.frozen,

    cutoffAt:
      event.registrationDeadlineAt
        ?.toISOString() ?? null,
  };
}

}
