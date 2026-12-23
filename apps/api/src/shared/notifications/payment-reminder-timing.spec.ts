import {
  isPaymentReminderDue,
  type PaymentReminderTimingInput,
} from './payment-reminder-timing';

import {
  REMINDER_HOUR_MS,
  REMINDER_DAY_MS,
} from './reminder-timing';

describe('Payment reminder timing', () => {
  const hour = REMINDER_HOUR_MS;

  const day = REMINDER_DAY_MS;

  const deadline = new Date(
    '2030-06-10T12:00:00.000Z',
  );

  function offset(
    milliseconds: number,
    base = deadline,
  ): Date {
    return new Date(
      base.getTime() + milliseconds,
    );
  }

  function input(
    overrides: Partial<PaymentReminderTimingInput> = {},
  ): PaymentReminderTimingInput {
    return {
      now: offset(-12 * hour),

      activationWatermark:
        offset(-10 * day),

      openedAt: offset(-7 * day),

      paymentDeadlineAt: deadline,

      ...overrides,
    };
  }

  it('delivers a reminder exactly 24 hours before the deadline', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: offset(-day),
        }),
      ),
    ).toBe(true);
  });

  it('delivers a reminder inside the final 24 hours', () => {
    expect(
      isPaymentReminderDue(input()),
    ).toBe(true);
  });

  it('does not deliver one millisecond before the reminder boundary', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: offset(-day - 1),
        }),
      ),
    ).toBe(false);
  });

  it('does not deliver 48 hours before the deadline', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: offset(-2 * day),
        }),
      ),
    ).toBe(false);
  });

  it('delivers one millisecond before the deadline', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: offset(-1),
        }),
      ),
    ).toBe(true);
  });

  it('does not deliver at the exact payment deadline', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: deadline,
        }),
      ),
    ).toBe(false);
  });

  it('does not deliver after the deadline', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: offset(hour),
        }),
      ),
    ).toBe(false);
  });

  it('does not deliver when no deadline exists', () => {
    expect(
      isPaymentReminderDue(
        input({
          paymentDeadlineAt: null,
        }),
      ),
    ).toBe(false);
  });

  it('suppresses a payment window shorter than 24 hours', () => {
    expect(
      isPaymentReminderDue(
        input({
          openedAt: offset(-18 * hour),
        }),
      ),
    ).toBe(false);
  });

  it('suppresses a payment window of exactly 24 hours', () => {
    expect(
      isPaymentReminderDue(
        input({
          openedAt: offset(-day),
        }),
      ),
    ).toBe(false);
  });

  it('allows a payment window longer than 24 hours by one millisecond', () => {
    expect(
      isPaymentReminderDue(
        input({
          openedAt: offset(-day - 1),
        }),
      ),
    ).toBe(true);
  });

  it('suppresses a zero-length payment window', () => {
    expect(
      isPaymentReminderDue(
        input({
          openedAt: deadline,
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an invalid negative payment window', () => {
    expect(
      isPaymentReminderDue(
        input({
          openedAt: offset(hour),
        }),
      ),
    ).toBe(false);
  });

  it('does not backfill reminders scheduled before activation', () => {
    expect(
      isPaymentReminderDue(
        input({
          activationWatermark:
            offset(-18 * hour),
        }),
      ),
    ).toBe(false);
  });

  it('allows a reminder scheduled exactly at activation', () => {
    expect(
      isPaymentReminderDue(
        input({
          activationWatermark:
            offset(-day),
        }),
      ),
    ).toBe(true);
  });

  it('suppresses an obsolete reminder after deadline extension', () => {
    expect(
      isPaymentReminderDue(
        input({
          paymentDeadlineAt:
            offset(3 * day),
        }),
      ),
    ).toBe(false);
  });

  it('allows a reminder when the extended deadline approaches', () => {
    const extendedDeadline =
      offset(3 * day);

    expect(
      isPaymentReminderDue(
        input({
          paymentDeadlineAt:
            extendedDeadline,

          now: offset(
            -12 * hour,
            extendedDeadline,
          ),
        }),
      ),
    ).toBe(true);
  });

  it('suppresses reminders before the payment window opens', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: offset(-8 * day),
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an invalid opening timestamp', () => {
    expect(
      isPaymentReminderDue(
        input({
          openedAt: new Date(NaN),
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an invalid deadline timestamp', () => {
    expect(
      isPaymentReminderDue(
        input({
          paymentDeadlineAt:
            new Date(NaN),
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an invalid current timestamp', () => {
    expect(
      isPaymentReminderDue(
        input({
          now: new Date(NaN),
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an invalid activation timestamp', () => {
    expect(
      isPaymentReminderDue(
        input({
          activationWatermark:
            new Date(NaN),
        }),
      ),
    ).toBe(false);
  });
});