import {
  Prisma,
} from '../../generated/prisma/client';

import {
  EVENT_TIME_ZONE,
} from '../../modules/events/event-time';

export interface EventExpenseConclusionInput {
  startsAt: Date | null;

  endsAt: Date | null;

  startDate: Date | null;

  endDate: Date | null;
}

/*
 * Resolve the end of an authoritative local calendar
 * day without relying on session-specific timestamp
 * decoding.
 */
async function resolveLocalDayConclusion(
  tx: Prisma.TransactionClient,
  date: Date,
): Promise<Date> {
  const localDate = date
    .toISOString()
    .slice(0, 10);

  const rows = await tx.$queryRaw<
    { conclusionEpochMs: bigint }[]
  >`
    SELECT (
      EXTRACT(
        EPOCH FROM (
          (
            ${localDate}::date + 1
          )::timestamp
          AT TIME ZONE ${EVENT_TIME_ZONE}
        )
      ) * 1000
    )::bigint AS "conclusionEpochMs"
  `;

  return new Date(
    Number(rows[0].conclusionEpochMs),
  );
}

export async function resolveEventExpenseConclusion(
  tx: Prisma.TransactionClient,

  event: EventExpenseConclusionInput,
): Promise<Date | null> {
  /*
   * Exact event conclusion has priority.
   */
  if (event.endsAt) {
    return event.endsAt;
  }

  /*
   * A legacy end date represents the end of
   * that local calendar day.
   */
  if (event.endDate) {
    return resolveLocalDayConclusion(
      tx,
      event.endDate,
    );
  }

  /*
   * Existing fallback for events without
   * an explicit conclusion.
   */
  if (event.startsAt) {
    return event.startsAt;
  }

  /*
   * Date-only historical event fallback.
   */
  if (event.startDate) {
    return resolveLocalDayConclusion(
      tx,
      event.startDate,
    );
  }

  return null;
}