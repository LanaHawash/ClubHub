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
    const localDate =
      event.endDate
        .toISOString()
        .slice(0, 10);

    const rows =
      await tx.$queryRaw<
        { conclusionAt: Date }[]
      >`
        SELECT (
          (
            ${localDate}::date + 1
          )::timestamp

          AT TIME ZONE ${EVENT_TIME_ZONE}
        ) AS "conclusionAt"
      `;

    return rows[0].conclusionAt;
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
   *
   * Do not open expenses at the beginning
   * of an unspecified event day.
   */
  if (event.startDate) {
    const localDate =
      event.startDate
        .toISOString()
        .slice(0, 10);

    const rows =
      await tx.$queryRaw<
        { conclusionAt: Date }[]
      >`
        SELECT (
          (
            ${localDate}::date + 1
          )::timestamp

          AT TIME ZONE ${EVENT_TIME_ZONE}
        ) AS "conclusionAt"
      `;

    return rows[0].conclusionAt;
  }

  return null;
}