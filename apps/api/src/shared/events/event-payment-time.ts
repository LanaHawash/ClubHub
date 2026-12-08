export const EVENT_PAYMENT_GRACE_MS =
  30 * 60 * 1000;

export function calculateEventPaymentGraceDeadline(
  nominalDeadlineAt: Date,
  eventStartsAt: Date,
): Date {
  return new Date(
    Math.min(
      nominalDeadlineAt.getTime() +
        EVENT_PAYMENT_GRACE_MS,

      eventStartsAt.getTime(),
    ),
  );
}

export function isWithinEventPaymentGrace(
  now: Date,
  graceEndsAt: Date,
  eventStartsAt: Date,
): boolean {
 return (
  now < graceEndsAt &&
  now < eventStartsAt
);
}
