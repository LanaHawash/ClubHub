import {
  evaluateRegistrationAvailability,
} from './event-registration-state';

import {
  assertEventPaymentInitiationAllowed,
} from './event-payment-rules';

import {
  Prisma,
} from '../../generated/prisma/client';

describe('Event nominal registration deadline', () => {
  const deadline =
    new Date('2027-01-01T10:00:00Z');

  const event = {
    status: 'PUBLISHED' as const,

    legacyHistorical: false,

    registrationOpen: true,

    registrationFrozenAt: null,

    cancelledAt: null,

    registrationDeadlineAt: deadline,

    startsAt:
      new Date('2027-01-01T12:00:00Z'),
  };

  it('allows registration immediately before the nominal deadline', () => {
    const result =
      evaluateRegistrationAvailability(
        event,

        new Date(
          deadline.getTime() - 1,
        ),

        false,
      );

    expect(result.allowed)
      .toBe(true);
  });

  it('rejects registration exactly at the nominal deadline', () => {
    const result =
      evaluateRegistrationAvailability(
        event,

        deadline,

        false,
      );

    expect(result).toMatchObject({
      allowed: false,

      reason:
        'REGISTRATION_DEADLINE_PASSED',
    });
  });

  it('rejects registration immediately after the nominal deadline', () => {
    const result =
      evaluateRegistrationAvailability(
        event,

        new Date(
          deadline.getTime() + 1,
        ),

        false,
      );

    expect(result).toMatchObject({
      allowed: false,

      reason:
        'REGISTRATION_DEADLINE_PASSED',
    });
  });

  it('rejects registration exactly at event start', () => {
    const result =
      evaluateRegistrationAvailability(
        {
          ...event,

          startsAt: deadline,
        },

        deadline,

        false,
      );

    expect(result.allowed)
      .toBe(false);
  });

  it('rejects registration during a material revision freeze before the deadline', () => {
    const now =
      new Date(
        deadline.getTime() - 60_000,
      );

    const result =
      evaluateRegistrationAvailability(
        {
          ...event,

          registrationFrozenAt: now,
        },

        now,

        false,
      );

    expect(result).toMatchObject({
      allowed: false,

      reason:
        'EVENT_REVISION_PENDING',
    });
  });

  it('rejects registration when capacity is full before the deadline', () => {
    const result =
      evaluateRegistrationAvailability(
        event,

        new Date(
          deadline.getTime() - 1,
        ),

        true,
      );

    expect(result).toMatchObject({
      allowed: false,

      reason: 'EVENT_FULL',
    });
  });

  


describe('Frozen event payment deadline', () => {
  const deadline =
    new Date('2027-01-01T10:00:00Z');

  const event = {
    status: 'PUBLISHED' as const,

    legacyHistorical: false,

    registrationOpen: true,

    registrationFrozenAt: null,

    cancelledAt: null,

    registrationDeadlineAt:
      new Date('2027-01-01T11:00:00Z'),

    startsAt:
      new Date('2027-01-01T12:00:00Z'),
  };

  const registration = {
    participationType:
      'ATTENDEE' as const,

    status:
      'PENDING_PAYMENT' as const,

    paymentStatus:
      'PENDING' as const,

    amountDue:
      new Prisma.Decimal('20.00'),

    currency: 'ILS',

    paymentDeadlineAt: deadline,
  };

  it('allows payment initiation immediately before the frozen registration deadline', () => {
    expect(() =>
      assertEventPaymentInitiationAllowed(
        event,

        registration,

        new Date(
          deadline.getTime() - 1,
        ),

        false,
      ),
    ).not.toThrow();
  });

  it('rejects payment initiation exactly at the frozen registration deadline', () => {
    expect(() =>
      assertEventPaymentInitiationAllowed(
        event,

        registration,

        deadline,

        false,
      ),
    ).toThrow();
  });

  it('rejects payment initiation after the frozen deadline even when the event deadline was extended', () => {
    expect(() =>
      assertEventPaymentInitiationAllowed(
        event,

        registration,

        new Date(
          deadline.getTime() + 1,
        ),

        false,
      ),
    ).toThrow();
  });

  it('enforces an earlier event deadline even when the frozen registration deadline is later', () => {
    const earlierDeadline =
      new Date('2027-01-01T09:30:00Z');

    expect(() =>
      assertEventPaymentInitiationAllowed(
        {
          ...event,

          registrationDeadlineAt:
            earlierDeadline,
        },

        registration,

        earlierDeadline,

        false,
      ),
    ).toThrow();
  });
});});