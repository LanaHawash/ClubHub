export const EVENT_TIME_ZONE = 'Asia/Hebron'

type EventSchedule = {
  startsAt: string | null
  startDate: string | null
  startTime?: string | null
}

export function eventLocalDate(
  instant: Date = new Date(),
): string {
  const parts = new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: EVENT_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    },
  ).formatToParts(instant)

  const get = (type: string) =>
    parts.find(part => part.type === type)?.value

  return `${get('year')}-${get('month')}-${get('day')}`
}

export function isPastEvent(
  event: EventSchedule,
  now: Date = new Date(),
): boolean {
  if (event.startsAt) {
    return new Date(event.startsAt).getTime() <= now.getTime()
  }

  if (!event.startDate) {
    return false
  }

  return event.startDate.slice(0, 10) < eventLocalDate(now)
}

/** An event counts as over once it ends, not once it starts. */
export function hasEventEnded(
  event: EventSchedule & { endsAt?: string | null },
  now: Date = new Date(),
): boolean {
  return event.endsAt
    ? new Date(event.endsAt).getTime() <= now.getTime()
    : isPastEvent(event, now)
}

export function formatEventDate(
  event: EventSchedule,
): string {
  if (event.startsAt) {
    return new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: EVENT_TIME_ZONE,
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      },
    ).format(new Date(event.startsAt))
  }

  if (event.startDate) {
    return new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      },
    ).format(
      new Date(
        event.startDate.slice(0, 10) +
          'T00:00:00.000Z',
      ),
    )
  }

  return 'Date TBA'
}

export function formatEventTime(
  event: EventSchedule,
): string {
  if (event.startsAt) {
    return new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: EVENT_TIME_ZONE,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      },
    ).format(new Date(event.startsAt))
  }

  if (
    event.startTime &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(event.startTime)
  ) {
    return event.startTime
  }

  return 'Time TBA'
}

export function eventSortTime(
  event: EventSchedule,
): number {
  if (event.startsAt) {
    return new Date(event.startsAt).getTime()
  }

  if (event.startDate) {
    return new Date(
      event.startDate.slice(0, 10) +
        'T00:00:00.000Z',
    ).getTime()
  }

  return Number.POSITIVE_INFINITY
}

export function formatEventDeadline(
  instant: string | null,
): string {
  if (!instant) {
    return 'Not specified'
  }

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: EVENT_TIME_ZONE,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  ).format(new Date(instant))
}

export function formatShortEventDeadline(
  instant: string | null,
): string {
  if (!instant) {
    return '—'
  }

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: EVENT_TIME_ZONE,
      day: 'numeric',
      month: 'short',
    },
  ).format(new Date(instant))
}