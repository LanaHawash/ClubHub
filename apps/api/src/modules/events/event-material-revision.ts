import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import type {
  Event,
  Prisma,
} from '../../generated/prisma/client';

import {
  EventMaterialRevisionDto,
} from './dto/event-material-revision.dto';

import {
  getEventLocalDate,
  getEventLocalTime,
  parseEventInstant,
} from './event-time';

const candidateKeys = [
  'baseRevision',
  'startsAt',
  'endsAt',
  'deliveryMode',
  'location',
  'registrationDeadlineAt',
  'capacity',
  'issuesCertificate',
  'collaboratingClubIds',
];

export function normalizeMaterialRevision(
  event: Event,

  dto: EventMaterialRevisionDto,

  now: Date,
) {
  if (
    !dto ||

    typeof dto !== 'object' ||

    Array.isArray(dto) ||

    Object.keys(dto).some(
      key => !candidateKeys.includes(key),
    ) ||

    candidateKeys.some(
      key =>
        !Object.prototype.hasOwnProperty.call(
          dto,
          key,
        ),
    )
  ) {
    throw new BadRequestException(
      'A complete allowlisted material revision configuration is required.',
    );
  }

  if (
    dto.baseRevision !==
      event.revision
  ) {
    throw new ConflictException({
      code: 'STALE_EVENT_REVISION',

      message:
        'The published event revision has changed.',

      currentRevision:
        event.revision,
    });
  }

  if (
  typeof dto.startsAt !== 'string' ||

  (
    dto.endsAt !== null &&
    typeof dto.endsAt !== 'string'
  ) ||

  (
    dto.registrationDeadlineAt !== null &&
    typeof dto.registrationDeadlineAt !== 'string'
  )
) {
  throw new BadRequestException(
    'Invalid material revision timestamps.',
  );
}

  const startsAt =
    parseEventInstant(
      dto.startsAt,

      'startsAt',
    );

  const endsAt =
    parseEventInstant(
      dto.endsAt,

      'endsAt',
    );

  const registrationDeadlineAt =
    parseEventInstant(
      dto.registrationDeadlineAt,

      'registrationDeadlineAt',
    );

  if (
    !startsAt ||

    startsAt <= now
  ) {
    throw new BadRequestException(
      'The proposed event start must be in the future.',
    );
  }

  if (
    endsAt &&

    endsAt <= startsAt
  ) {
    throw new BadRequestException(
      'The proposed end must follow the proposed start.',
    );
  }

  if (
    dto.deliveryMode !== 'ONLINE' &&

    dto.deliveryMode !== 'IN_PERSON'
  ) {
    throw new BadRequestException(
      'Invalid proposed delivery mode.',
    );
  }

  if (
    dto.location !== null &&

    (
      typeof dto.location !==
        'string' ||

      dto.location.length > 255
    )
  ) {
    throw new BadRequestException(
      'Invalid proposed location.',
    );
  }

  const location =
    dto.location?.trim() ||
    null;

  if (
    dto.deliveryMode === 'IN_PERSON' &&

    !location
  ) {
    throw new BadRequestException(
      'An in-person event requires a location.',
    );
  }

 if (
  dto.deliveryMode === 'ONLINE' &&

  !location
) {
  throw new BadRequestException(
    'An online platform name is required.',
  );
}

if (
  dto.deliveryMode === 'ONLINE' &&

  !event.registrationOpen
) {
  throw new BadRequestException(
    'Online events must require registration.',
  );
}

  if (event.registrationOpen) {
    if (
      !registrationDeadlineAt ||

      registrationDeadlineAt >= startsAt
    ) {
      throw new BadRequestException(
        'A registration deadline before the proposed start is required.',
      );
    }

    if (
      dto.capacity !== null &&

      (
        !Number.isInteger(dto.capacity) ||

        dto.capacity < 1 ||

        dto.capacity > 2147483647
      )
    ) {
      throw new BadRequestException(
        'Capacity must be a positive integer or null.',
      );
    }
  } else {
    if (
      registrationDeadlineAt !== null ||

      dto.capacity !== null
    ) {
      throw new BadRequestException(
        'Informational events cannot have a registration deadline or capacity.',
      );
    }
  }

  if (
    typeof dto.issuesCertificate !==
      'boolean'
  ) {
    throw new BadRequestException(
      'Invalid certificate configuration.',
    );
  }

  if (
    !event.registrationOpen &&

    dto.issuesCertificate
  ) {
    throw new BadRequestException(
      'Informational events cannot issue attendance certificates.',
    );
  }

  if (
    !Array.isArray(
      dto.collaboratingClubIds,
    ) ||

    dto.collaboratingClubIds.length > 100 ||

    dto.collaboratingClubIds.some(
      id =>
        typeof id !== 'string' ||

        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          id,
        ),
    )
  ) {
    throw new BadRequestException(
      'Invalid collaborating club identifiers.',
    );
  }

  const collaboratingClubIds =
    dto.collaboratingClubIds
      .map(id => id.toLowerCase())
      .sort();

  if (
    new Set(
      collaboratingClubIds,
    ).size !==
      collaboratingClubIds.length ||

    collaboratingClubIds.includes(
      event.clubId.toLowerCase(),
    )
  ) {
    throw new BadRequestException(
      'Collaborating clubs must be unique and cannot include the primary organizer.',
    );
  }

  return {
    startsAt,

    endsAt,

    startDate:
      getEventLocalDate(
        startsAt,
      ),

    endDate:
      getEventLocalDate(
        endsAt,
      ),

    startTime:
      getEventLocalTime(
        startsAt,
      ),

    endTime:
      getEventLocalTime(
        endsAt,
      ),

    deliveryMode:
      dto.deliveryMode,

    location,

    registrationDeadlineAt,

    registrationDeadline:
      getEventLocalDate(
        registrationDeadlineAt,
      ),

    capacity:
      dto.capacity,

    issuesCertificate:
      dto.issuesCertificate,

    collaboratingClubIds,
  };
}

export type NormalizedMaterialRevision =
  ReturnType<
    typeof normalizeMaterialRevision
  >;

export function buildMaterialRevisionSnapshot(
  baseSnapshot:
    Prisma.InputJsonObject,

  candidate:
    NormalizedMaterialRevision,

  proposedRevision: number,
): Prisma.InputJsonObject {
  return {
    ...baseSnapshot,

    revision:
      proposedRevision,

    startsAt:
      candidate.startsAt.toISOString(),

    endsAt:
      candidate.endsAt?.toISOString() ??
      null,

    startDate:
      candidate.startDate
        ?.toISOString()
        .slice(0, 10) ??
      null,

    endDate:
      candidate.endDate
        ?.toISOString()
        .slice(0, 10) ??
      null,

    deliveryMode:
      candidate.deliveryMode,

    location:
      candidate.location,

    registrationDeadlineAt:
      candidate.registrationDeadlineAt
        ?.toISOString() ??
      null,

    capacity:
      candidate.capacity,

    issuesCertificate:
      candidate.issuesCertificate,

    collaboratingClubIds:
      candidate.collaboratingClubIds,
  };




}

export function readMaterialRevisionSnapshot(
  snapshot: Prisma.JsonValue,

  baseRevision: number,
): EventMaterialRevisionDto {
  if (
    !snapshot ||

    typeof snapshot !== 'object' ||

    Array.isArray(snapshot)
  ) {
    throw new ConflictException({
      code: 'INVALID_EVENT_REVISION_SNAPSHOT',

      message:
        'The stored event revision is invalid.',
    });
  }

  const {
    startsAt,

    endsAt,

    deliveryMode,

    location,

    registrationDeadlineAt,

    capacity,

    issuesCertificate,

    collaboratingClubIds,
  } = snapshot;

  if (
    typeof startsAt !== 'string' ||

    (
      endsAt !== null &&
      typeof endsAt !== 'string'
    ) ||

    (
      deliveryMode !== 'IN_PERSON' &&
      deliveryMode !== 'ONLINE'
    ) ||

    (
      location !== null &&
      typeof location !== 'string'
    ) ||

    (
      registrationDeadlineAt !== null &&
      typeof registrationDeadlineAt !== 'string'
    ) ||

    (
      capacity !== null &&
      typeof capacity !== 'number'
    ) ||

    typeof issuesCertificate !== 'boolean' ||

    !Array.isArray(collaboratingClubIds)
  ) {
    throw new ConflictException({
      code: 'INVALID_EVENT_REVISION_SNAPSHOT',

      message:
        'The stored material configuration is incomplete or invalid.',
    });
  }

  const clubIds: string[] = [];

  for (const clubId of collaboratingClubIds) {
    if (typeof clubId !== 'string') {
      throw new ConflictException({
        code: 'INVALID_EVENT_REVISION_SNAPSHOT',

        message:
          'Invalid stored collaborating club identifier.',
      });
    }

    clubIds.push(clubId);
  }

  return {
    baseRevision,

    startsAt,

    endsAt,

    deliveryMode,

    location,

    registrationDeadlineAt,

    capacity,

    issuesCertificate,

    collaboratingClubIds:
      clubIds,
  };


}

export function assertImmutableMaterialSnapshot(
  storedSnapshot: Prisma.JsonValue,

  currentSnapshot: Prisma.InputJsonObject,
): void {
  if (
    !storedSnapshot ||

    typeof storedSnapshot !== 'object' ||

    Array.isArray(storedSnapshot)
  ) {
    throw new ConflictException({
      code: 'INVALID_EVENT_REVISION_SNAPSHOT',

      message:
        'The stored material revision snapshot is invalid.',
    });
  }

  const immutableFields = [
    'eventId',
    'organizerClubId',
    'category',
    'registrationOpen',
    'eligibility',
    'eligibleFacultyIds',
    'eligibleMajorIds',
    'isFree',
    'memberFee',
    'nonMemberFee',
    'currency',
  ] as const;

  for (const field of immutableFields) {
    const storedValue =
      storedSnapshot[field];

    const currentValue =
      currentSnapshot[field];

    if (
      JSON.stringify(storedValue) !==
        JSON.stringify(currentValue)
    ) {
      throw new ConflictException({
        code: 'IMMUTABLE_PUBLISHED_FIELD',

        message:
          'The candidate changes an immutable published-event field.',

        field,
      });
    }
  }


}

function canonicalJson(
  value: Prisma.JsonValue,
): string {
  if (Array.isArray(value)) {
    return `[${value
      .map(item =>
        canonicalJson(item),
      )
      .join(',')}]`;
  }

  if (
    value !== null &&

    typeof value === 'object'
  ) {
    return `{${Object.keys(value)
      .sort()
      .map(key =>
        `${JSON.stringify(key)}:${canonicalJson(
          value[key] ?? null,
        )}`,
      )
      .join(',')}}`;
  }

  return JSON.stringify(value);
}

export function eventRevisionSnapshotsMatch(
  first: Prisma.JsonValue,

  second: Prisma.JsonValue,
): boolean {
  return (
    canonicalJson(first) ===
      canonicalJson(second)
  );
}
