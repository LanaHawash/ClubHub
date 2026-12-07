import {
  EventStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  getEventLocalDate,
} from './event-time';

export type PublicEventPeriod =
  'upcoming' | 'past';

export type EventRegistrationState =
  | 'NOT_REQUIRED'
  | 'OPEN'
  | 'CLOSED'
  | 'UNAVAILABLE'
  | 'FROZEN'
  | 'FULL';

type EventSchedule = {
  startsAt: Date | null;

  endsAt: Date | null;

  startDate: Date | null;

  endDate: Date | null;
};

type RegistrationEvent =
  EventSchedule & {
    status: EventStatus;

    registrationOpen: boolean;

    registrationDeadlineAt: Date | null;

    legacyHistorical: boolean;

    registrationFrozenAt?: Date | null;

    cancelledAt?: Date | null;
  };

export function getPublicEventPeriod(
  event: EventSchedule,

  now: Date = new Date(),
): PublicEventPeriod {
  if (event.startsAt) {
    return event.startsAt > now
      ? 'upcoming'
      : 'past';
  }

  const today =
    getEventLocalDate(now)!;

  return (
    event.startDate &&
    event.startDate >= today
  )
    ? 'upcoming'
    : 'past';
}

export function hasEventEnded(
  event: EventSchedule,

  now: Date = new Date(),
): boolean {
  if (event.endsAt) {
    return event.endsAt <= now;
  }

  const today =
    getEventLocalDate(now)!;

  // A date-only end remains valid throughout
  // that university-local calendar day.

  if (event.endDate) {
    return event.endDate < today;
  }

  if (event.startsAt) {
    return event.startsAt <= now;
  }

  return (
    event.startDate !== null &&
    event.startDate < today
  );
}

export function getEventRegistrationState(
  event: RegistrationEvent,

  now: Date = new Date(),

  isFull = false,
): EventRegistrationState {
  if (
    event.status !== EventStatus.PUBLISHED ||
    event.cancelledAt
  ) {
    return 'UNAVAILABLE';
  }

  if (!event.registrationOpen) {
    return 'NOT_REQUIRED';
  }

  if (
    getPublicEventPeriod(
      event,
      now,
    ) === 'past'
  ) {
    return 'CLOSED';
  }

  if (
    event.legacyHistorical ||
    !event.startsAt ||
    !event.registrationDeadlineAt
  ) {
    return 'UNAVAILABLE';
  }

  if (
    event.registrationDeadlineAt <= now ||
    event.startsAt <= now
  ) {
    return 'CLOSED';
  }

  if (event.registrationFrozenAt) {
    return 'FROZEN';
  }

  if (isFull) {
    return 'FULL';
  }

  return 'OPEN';
}

export function upcomingEventWhere(
  now: Date,
): Prisma.EventWhereInput {
  const today =
    getEventLocalDate(now)!;

  return {
    OR: [
      {
        startsAt: {
          gt: now,
        },
      },

      {
        startsAt: null,

        startDate: {
          gte: today,
        },
      },
    ],
  };
}

export function pastEventWhere(
  now: Date,
): Prisma.EventWhereInput {
  const today =
    getEventLocalDate(now)!;

  return {
    OR: [
      {
        startsAt: {
          lte: now,
        },
      },

      {
        startsAt: null,

        startDate: {
          lt: today,
        },
      },
    ],
  };
}
export function endedEventWhere(
  now: Date,
): Prisma.EventWhereInput {
  const today =
    getEventLocalDate(now)!;

  return {
    OR: [
      // Exact ending timestamp takes precedence.
      {
        endsAt: {
          lte: now,
        },
      },

      // Date-only ending: the event remains
      // ongoing throughout its local ending day.
      {
        endsAt: null,

        endDate: {
          lt: today,
        },
      },

      // No ending specified: use the exact start.
      {
        endsAt: null,

        endDate: null,

        startsAt: {
          lte: now,
        },
      },

      // Historical event without exact timestamps.
      {
        endsAt: null,

        endDate: null,

        startsAt: null,

        startDate: {
          lt: today,
        },
      },
    ],
  };
}

export function publicEventVisibilityWhere(
  now: Date,
): Prisma.EventWhereInput {
  return {
    status: EventStatus.PUBLISHED,

    startDate: {
      not: null,
    },

    OR: [
      // Completed events remain publicly visible,
      // even after participating clubs archive.
      endedEventWhere(now),

      // Non-ended events require all participating
      // clubs to remain active.
      {
        AND: [
          {
            club: {
              status: 'ACTIVE',
            },
          },

          {
            collaborators: {
              none: {
                status: 'ACCEPTED',

                club: {
                  status: 'ARCHIVED',
                },
              },
            },
          },
        ],
      },
    ],
  };
}