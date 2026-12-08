import {
  calculateEventPaymentGraceDeadline,
  isWithinEventPaymentGrace,
} from './event-payment-time';

describe('Event payment grace period', () => {
  const deadline =
    new Date('2027-01-01T10:00:00Z');

  it.each([
    [
      '2027-01-01T12:00:00Z',
      '2027-01-01T10:30:00Z',
    ],

    [
      '2027-01-01T10:15:00Z',
      '2027-01-01T10:15:00Z',
    ],

    [
      '2027-01-01T10:05:00Z',
      '2027-01-01T10:05:00Z',
    ],
  ])(
    'calculates the correct grace cutoff for event start %s',
    (startsAt, expected) => {
      expect(
        calculateEventPaymentGraceDeadline(
          deadline,
          new Date(startsAt),
        ).toISOString(),
      ).toBe(new Date(expected).toISOString());
    },
  );

  it.each([
    [
      '2027-01-01T10:29:59.999Z',
      '2027-01-01T10:30:00Z',
      '2027-01-01T12:00:00Z',
      true,
    ],

    [
      '2027-01-01T10:30:00Z',
      '2027-01-01T10:30:00Z',
      '2027-01-01T12:00:00Z',
      false,
    ],

    [
      '2027-01-01T10:30:00.001Z',
      '2027-01-01T10:30:00Z',
      '2027-01-01T12:00:00Z',
      false,
    ],

    [
      '2027-01-01T10:15:00Z',
      '2027-01-01T10:15:00Z',
      '2027-01-01T10:15:00Z',
      false,
    ],

    [
      '2027-01-01T10:14:59.999Z',
      '2027-01-01T10:15:00Z',
      '2027-01-01T10:15:00Z',
      true,
    ],
  ] as const)(
    'evaluates payment time %s against grace %s and start %s',
    (now, graceEndsAt, startsAt, expected) => {
      expect(
        isWithinEventPaymentGrace(
          new Date(now),
          new Date(graceEndsAt),
          new Date(startsAt),
        ),
      ).toBe(expected);
    },
  );
});