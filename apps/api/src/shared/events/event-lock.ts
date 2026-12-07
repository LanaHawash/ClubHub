import {
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client';



export type EventTransaction = Prisma.TransactionClient;

/**
 * Locks an event row until the current transaction
 * commits or rolls back.
 *
 * Every capacity-affecting operation must acquire
 * this lock before checking or modifying registrations.
 *
 * Lock ordering:
 *
 * 1. Participating clubs, when required, sorted by UUID.
 * 2. Events, sorted by UUID.
 * 3. Event registrations.
 * 4. Payments, attempts and refunds.
 * 5. Actor authorization rows, where applicable.
 *
 * Never acquire earlier locks after later locks.
 */
export async function lockEvent(
  tx: EventTransaction,
  eventId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id"
    FROM "Event"
    WHERE "id" = ${eventId}::uuid
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new NotFoundException('Event not found.');
  }
}

/**
 * Locks multiple events in deterministic UUID order.
 *
 * Duplicate event IDs are removed before locking.
 */
export async function lockEvents(
  tx: EventTransaction,
  eventIds: readonly string[],
): Promise<void> {
  const sortedEventIds = [...new Set(
    eventIds.map((id) => id.toLowerCase()),
  )].sort();

  for (const eventId of sortedEventIds) {
    await lockEvent(tx, eventId);
  }
}

/**
 * Reads authoritative PostgreSQL time.
 *
 * Call after acquiring the required transaction locks
 * so waiting for a lock cannot allow an expired
 * registration or payment to proceed.
 */
export async function getEventTransactionTime(
  tx: EventTransaction,
): Promise<Date> {
  const rows = await tx.$queryRaw<{ now: Date }[]>`
    SELECT clock_timestamp() AS now
  `;

  return rows[0].now;


}

/**
 * Locks participating clubs in deterministic order.
 */
export async function lockEventClubs(
  tx: EventTransaction,

  clubIds: readonly string[],
): Promise<void> {
  const sortedClubIds = [
    ...new Set(
      clubIds.map(
        (id) => id.toLowerCase(),
      ),
    ),
  ].sort();

  for (const clubId of sortedClubIds) {
    const rows =
      await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Club"
        WHERE "id" = ${clubId}::uuid
        FOR UPDATE
      `;

    if (rows.length === 0) {
      throw new NotFoundException(
        'Participating club not found.',
      );
    }
  }
}

/**
 * Locks clubs before the event to prevent
 * inconsistent transaction lock ordering.
 */
export async function lockEventWithClubs(
  tx: EventTransaction,

  eventId: string,

  additionalClubIds: readonly string[] = [],
): Promise<void> {
  const initial =
    await tx.event.findUnique({
      where: {
        id: eventId,
      },

      select: {
        clubId: true,


        collaborators: {
          select: {
            clubId: true,
          },
        },
      },
    });

  if (!initial) {
    throw new NotFoundException(
      'Event not found.',
    );
  }

  const initialClubIds = [
    ...new Set([
      initial.clubId,

      ...initial.collaborators.map(
        (item) => item.clubId,
      ),

      ...additionalClubIds,
    ].map(id => id.toLowerCase())),
  ].sort();

  await lockEventClubs(
    tx,

    initialClubIds,
  );

  await lockEvent(
    tx,

    eventId,
  );

  const current =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      select: {
        clubId: true,

      

        collaborators: {
          select: {
            clubId: true,
          },
        },
      },
    });

  const currentClubIds = [
    ...new Set([
      current.clubId,

      ...current.collaborators.map(
        (item) => item.clubId,
      ),

      ...additionalClubIds,
    ].map(id => id.toLowerCase())),
  ].sort();

  if (
  JSON.stringify(initialClubIds) !==
    JSON.stringify(currentClubIds)
) {
  throw new ConflictException({
    code: 'EVENT_PARTICIPATION_CHANGED',

    message:
      'The participating clubs changed while acquiring locks. Refresh and retry.',
  });
}
}
