import {
  EventParticipationType,
  EventRegistrationStatus,
} from '../../generated/prisma/client';

import type {
  EventTransaction,
} from './event-lock';

export interface EventCapacitySnapshot {
  capacity: number | null;
  confirmedAttendeeCount: number;
  remainingSeats: number | null;
  isFull: boolean;
}

/**
 * Calculates event capacity using confirmed ordinary
 * attendees only.
 *
 * Organizers and pending registrations do not occupy seats.
 *
 * A null capacity represents unlimited attendance.
 */
export function calculateEventCapacity(
  capacity: number | null,
  confirmedAttendeeCount: number,
): EventCapacitySnapshot {
  if (
    !Number.isSafeInteger(confirmedAttendeeCount) ||
    confirmedAttendeeCount < 0
  ) {
    throw new RangeError(
      'Confirmed attendee count must be a nonnegative integer.',
    );
  }

  if (
    capacity !== null &&
    (
      !Number.isSafeInteger(capacity) ||
      capacity < 0
    )
  ) {
    throw new RangeError(
      'Event capacity must be null or a nonnegative integer.',
    );
  }

  const remainingSeats =
    capacity === null
      ? null
      : Math.max(
          0,
          capacity - confirmedAttendeeCount,
        );

  return {
    capacity,
    confirmedAttendeeCount,
    remainingSeats,
    isFull:
      remainingSeats !== null &&
      remainingSeats === 0,
  };
}

/**
 * Counts only confirmed ordinary attendees.
 *
 * Organizer participation, pending payments,
 * cancelled registrations and expired registrations
 * never consume event capacity.
 */
export async function countConfirmedAttendees(
  tx: EventTransaction,
  eventId: string,
): Promise<number> {
  return tx.eventRegistration.count({
    where: {
      eventId,

      participationType:
        EventParticipationType.ATTENDEE,

      status:
        EventRegistrationStatus.CONFIRMED,
    },
  });
}

/**
 * Reads the current event capacity snapshot.
 *
 * For capacity-affecting writes, callers MUST acquire
 * the event row lock first and use the same transaction.
 *
 * Read-only availability projections are advisory and
 * must never replace an authoritative locked check.
 */
export async function getEventCapacity(
  tx: EventTransaction,
  eventId: string,
  capacity: number | null,
): Promise<EventCapacitySnapshot> {
  const confirmedAttendeeCount =
    await countConfirmedAttendees(
      tx,
      eventId,
    );

  return calculateEventCapacity(
    capacity,
    confirmedAttendeeCount,
  );
}