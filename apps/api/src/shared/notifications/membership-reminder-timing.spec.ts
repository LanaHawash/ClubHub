import {
  resolveMembershipExpiryReminder,
} from './membership-reminder-timing';

import {
  REMINDER_DAY_MS,
} from './reminder-timing';

describe('resolveMembershipExpiryReminder', () => {
  const expiresAt = new Date(
    '2027-01-15T12:00:00.000Z',
  );

  const activationWatermark = new Date(
    '2027-01-01T00:00:00.000Z',
  );

  function resolveAt(
    now: Date,
    watermark = activationWatermark,
  ) {
    return resolveMembershipExpiryReminder({
      now,
      activationWatermark: watermark,
      expiresAt,
    });
  }

  it('returns null before the seven-day milestone', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() -
        7 * REMINDER_DAY_MS - 1,
    ))).toBeNull();
  });

  it('selects the seven-day milestone at its boundary', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() -
        7 * REMINDER_DAY_MS,
    ))).toBe('SEVEN_DAYS');
  });

  it('selects seven days before the final reminder becomes due', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() -
        REMINDER_DAY_MS - 1,
    ))).toBe('SEVEN_DAYS');
  });

  it('selects the 24-hour milestone at its boundary', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() -
        REMINDER_DAY_MS,
    ))).toBe('TWENTY_FOUR_HOURS');
  });

  it('prioritizes the final reminder after downtime', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() -
        60 * 60 * 1000,
    ))).toBe('TWENTY_FOUR_HOURS');
  });

  it('selects the final reminder immediately before expiry', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() - 1,
    ))).toBe('TWENTY_FOUR_HOURS');
  });

  it('selects effective expiry at the exact deadline', () => {
    expect(resolveAt(expiresAt))
      .toBe('EXPIRED');
  });

  it('selects effective expiry after the deadline', () => {
    expect(resolveAt(new Date(
      expiresAt.getTime() + 1,
    ))).toBe('EXPIRED');
  });

  it('suppresses historical expiry before activation', () => {
    expect(resolveAt(
      new Date(expiresAt.getTime() + 1000),
      new Date(expiresAt.getTime() + 1),
    )).toBeNull();
  });

  it('suppresses a seven-day occurrence before activation', () => {
    expect(resolveAt(
      new Date(
        expiresAt.getTime() -
          3 * REMINDER_DAY_MS,
      ),
      new Date(
        expiresAt.getTime() -
          5 * REMINDER_DAY_MS,
      ),
    )).toBeNull();
  });

  it('allows a final reminder after activation', () => {
    expect(resolveAt(
      new Date(
        expiresAt.getTime() -
          REMINDER_DAY_MS,
      ),
      new Date(
        expiresAt.getTime() -
          3 * REMINDER_DAY_MS,
      ),
    )).toBe('TWENTY_FOUR_HOURS');
  });

  it('suppresses both upcoming milestones before activation', () => {
    const watermark = new Date(
      expiresAt.getTime() - 1000,
    );

    expect(resolveAt(
      new Date(expiresAt.getTime() - 500),
      watermark,
    )).toBeNull();
  });
});