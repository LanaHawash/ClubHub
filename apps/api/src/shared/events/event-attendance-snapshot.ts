import {
  ConflictException,
} from '@nestjs/common';

import {
  EventParticipationType,
} from '../../generated/prisma/client';

export interface FinalizedAttendanceParticipant {
  registrationId: string;
  generation: number;
  eventRevision: number;
  participationType: EventParticipationType;
  attendanceId: string | null;
  status: 'PRESENT' | 'ABSENT';
}

export interface FinalizedAttendanceSnapshot {
  version: 1;
  eventRevision: number;
  finalizedAt: string;
  participants: FinalizedAttendanceParticipant[];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalidSnapshot(): never {
  throw new ConflictException({
    code: 'ATTENDANCE_SNAPSHOT_INVALID',
    message:
      'The finalized attendance snapshot is missing or inconsistent.',
  });
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  );
}

function isPositiveInteger(
  value: unknown,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

export function parseAttendanceFinalizationSnapshot(
  value: unknown,
  expectedRevision: number,
  expectedFinalizedAt: Date,
): FinalizedAttendanceSnapshot {
  if (
    !isObject(value) ||
    value.version !== 1 ||
    value.eventRevision !== expectedRevision ||
    value.finalizedAt !==
      expectedFinalizedAt.toISOString() ||
    !Array.isArray(value.participants)
  ) {
    return invalidSnapshot();
  }

  const participants:
    FinalizedAttendanceParticipant[] = [];

  const registrationIds = new Set<string>();
  const attendanceIds = new Set<string>();

  for (const participant of value.participants) {
    if (
      !isObject(participant) ||
      !isUuid(participant.registrationId) ||
      !isPositiveInteger(participant.generation) ||
      participant.eventRevision !== expectedRevision ||
      (
        participant.participationType !==
          EventParticipationType.ATTENDEE &&
        participant.participationType !==
          EventParticipationType.ORGANIZER
      ) ||
      (
        participant.status !== 'PRESENT' &&
        participant.status !== 'ABSENT'
      ) ||
      (
        participant.attendanceId !== null &&
        !isUuid(participant.attendanceId)
      ) ||
      (
        participant.status === 'PRESENT' &&
        participant.attendanceId === null
      )
    ) {
      return invalidSnapshot();
    }

    if (
      registrationIds.has(
        participant.registrationId,
      )
    ) {
      return invalidSnapshot();
    }

    registrationIds.add(
      participant.registrationId,
    );

    if (participant.attendanceId !== null) {
      if (
        attendanceIds.has(
          participant.attendanceId,
        )
      ) {
        return invalidSnapshot();
      }

      attendanceIds.add(
        participant.attendanceId,
      );
    }

    participants.push({
      registrationId:
        participant.registrationId,

      generation:
        participant.generation,

      eventRevision:
        expectedRevision,

      participationType:
        participant.participationType,

      attendanceId:
        participant.attendanceId,

      status:
        participant.status,
    });
  }

  return {
    version: 1,
    eventRevision: expectedRevision,
    finalizedAt:
      expectedFinalizedAt.toISOString(),
    participants,
  };
}