import { BadRequestException } from '@nestjs/common';

import {
  EventCategory,
  Prisma,
} from '../../generated/prisma/client';

import { EventContentDto } from './dto/event-content.dto';

import {
  getEventLocalDate,
  getEventLocalTime,
  parseEventDate,
  parseEventInstant,
} from './event-time';
import {
  isStoredImageFilename,
} from '../../shared/uploads/image-validation';

function optionalText(
  value: string | null | undefined,
): string | null {
  return value?.trim() || null;
}

function validateHttpsUrl(
  value: string,
  field: string,
): void {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException(
      `${field} must be a valid HTTPS URL.`,
    );
  }

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password
  ) {
    throw new BadRequestException(
      `${field} must use HTTPS without embedded credentials.`,
    );
  }
}

export function normalizeEventContent(
  dto: EventContentDto,
) {
  const startsAt = parseEventInstant(
    dto.startsAt,
    'startsAt',
  );

  const endsAt = parseEventInstant(
    dto.endsAt,
    'endsAt',
  );

  const registrationDeadlineAt = parseEventInstant(
    dto.registrationDeadlineAt,
    'registrationDeadlineAt',
  );

  const startDate = getEventLocalDate(startsAt);

  const explicitEndDate = dto.endDate
    ? parseEventDate(dto.endDate, 'endDate')
    : null;

  const derivedEndDate = getEventLocalDate(endsAt);

  if (
    explicitEndDate &&
    derivedEndDate &&
    explicitEndDate.getTime() !== derivedEndDate.getTime()
  ) {
    throw new BadRequestException(
      'endDate must match the local date of endsAt.',
    );
  }

  const endDate = explicitEndDate ?? derivedEndDate;

  if (
    startsAt &&
    endsAt &&
    endsAt <= startsAt
  ) {
    throw new BadRequestException(
      'The event end must be after its start.',
    );
  }

  if (
    startDate &&
    endDate &&
    endDate < startDate
  ) {
    throw new BadRequestException(
      'The event end date cannot precede its start date.',
    );
  }

  const meetingLink = optionalText(dto.meetingLink);

  if (meetingLink) {
    validateHttpsUrl(meetingLink, 'Meeting link');
  }

  const imageUrl = optionalText(dto.imageUrl);

if (imageUrl) {
  if (imageUrl.startsWith('/')) {
    const match = imageUrl.match(
      /^\/api\/events\/images\/([^/]+)$/,
    );

    if (
      !match ||
      !isStoredImageFilename(match[1])
    ) {
      throw new BadRequestException(
        'Invalid uploaded event image URL.',
      );
    }
  } else {
    validateHttpsUrl(
      imageUrl,

      'Event image',
    );
  }
}

  return {
    title: dto.title.trim(),

    description: dto.description?.trim() ?? '',

    category: dto.category ?? EventCategory.OTHER,

    startsAt,
    endsAt,

    startDate,
    endDate,

    startTime: getEventLocalTime(startsAt),
    endTime: getEventLocalTime(endsAt),

    deliveryMode: dto.deliveryMode ?? null,
    location: optionalText(dto.location),
    meetingLink,
    imageUrl,

    registrationOpen: dto.registrationOpen,

    registrationDeadlineAt,

    registrationDeadline:
      getEventLocalDate(registrationDeadlineAt),

    capacity: dto.capacity ?? null,

    eligibility: dto.eligibility,

    isFree: dto.isFree,

    memberFee: new Prisma.Decimal(dto.memberFee),

    nonMemberFee: new Prisma.Decimal(dto.nonMemberFee),

    issuesCertificate: dto.issuesCertificate,
  };
}