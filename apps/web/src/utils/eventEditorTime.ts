import {
  EVENT_TIME_ZONE,
} from './eventDates.ts'

const formatter = new Intl.DateTimeFormat(
  'en-GB',
  {
    timeZone: EVENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  },
)

export function toEventLocalInput(
  instant: string | Date | null,
): string {
  if (!instant) {
    return ''
  }

  const date = new Date(instant)

  if (!Number.isFinite(date.getTime())) {
    return ''
  }

  const parts =
    formatter.formatToParts(date)

  const get = (type: string) =>
    parts.find(
      part => part.type === type,
    )?.value

  return (
    `${get('year')}-${get('month')}-${get('day')}` +
    `T${get('hour')}:${get('minute')}`
  )
}

export function fromEventLocalInput(
  value: string,
): string | null {
  if (!value) {
    return null
  }

  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
  ) {
    throw new Error(
      'Enter a valid date and time.',
    )
  }

  const nominal =
    new Date(`${value}:00.000Z`)

  if (
    !Number.isFinite(nominal.getTime()) ||
    nominal.toISOString().slice(0, 16) !== value
  ) {
    throw new Error(
      'Enter a valid date and time.',
    )
  }

  const matches: string[] = []

  // Resolve the local time against the university's
  // actual timezone rules rather than a fixed offset.

  for (
    let offset = -14 * 60;
    offset <= 14 * 60;
    offset += 15
  ) {
    const candidate = new Date(
      nominal.getTime() - offset * 60_000,
    )

    if (
      toEventLocalInput(candidate) === value
    ) {
      matches.push(
        candidate.toISOString(),
      )
    }
  }

  if (matches.length === 0) {
    throw new Error(
      'This local time does not exist because of a clock change. Choose another time.',
    )
  }

  if (matches.length > 1) {
    throw new Error(
      'This local time occurs twice because of a clock change. Choose another time.',
    )
  }

  return matches[0]
}

export function futureEventLocalInput(
  daysFromNow: number,
  hour: number,
  minute: number,
): string {
  const current =
    toEventLocalInput(new Date())

  const date =
    new Date(
      `${current.slice(0, 10)}T00:00:00.000Z`,
    )

  date.setUTCDate(
    date.getUTCDate() + daysFromNow,
  )

  const pad = (n: number) =>
    String(n).padStart(2, '0')

  return (
    date.toISOString().slice(0, 10) +
    `T${pad(hour)}:${pad(minute)}`
  )
}