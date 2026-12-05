import { BadRequestException } from '@nestjs/common';

export const EVENT_TIME_ZONE = 'Asia/Hebron';

export function parseEventDate(
  value: string,
  field: string,
): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(
      `${field} must use YYYY-MM-DD format.`,
    );
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(
      `${field} contains an invalid calendar date.`,
    );
  }

  return date;
}

export function parseEventInstant(
  value: string | null | undefined,
  field: string,
): Date | null {
  if (value === null || value === undefined) {
    return null;
  }

  const match = value.match(
    /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,3})?)?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/,
  );

  if (!match) {
    throw new BadRequestException(
      `${field} must be a valid ISO timestamp with an explicit timezone.`,
    );
  }

  parseEventDate(match[1], field);

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(
      `${field} contains an invalid timestamp.`,
    );
  }

  return date;
}

export function getEventLocalParts(instant: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: EVENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value;

  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

export function getEventLocalDate(
  instant: Date | null,
): Date | null {
  if (!instant) {
    return null;
  }

  return parseEventDate(
    getEventLocalParts(instant).date,
    'Local event date',
  );
}

export function getEventLocalTime(
  instant: Date | null,
): string | null {
  return instant
    ? getEventLocalParts(instant).time
    : null;
}