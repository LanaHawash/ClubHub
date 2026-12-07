import {
  EventStatus,
} from '../../generated/prisma/client';

import {
  evaluateRegistrationAvailability,
} from './event-registration-state';

import type {
  RegistrationAvailabilityInput,
} from './event-registration-state';

describe('evaluateRegistrationAvailability', () => {
  const now = new Date(
    '2030-01-01T10:00:00.000Z',
  );

  const deadline = new Date(
    '2030-01-01T11:00:00.000Z',
  );

  const startsAt = new Date(
    '2030-01-01T12:00:00.000Z',
  );

  function createEvent(
    overrides: Partial<RegistrationAvailabilityInput> = {},
  ): RegistrationAvailabilityInput {
    return {
      status: EventStatus.PUBLISHED,
      legacyHistorical: false,
      registrationOpen: true,
      registrationFrozenAt: null,
      cancelledAt: null,
      startsAt,
      registrationDeadlineAt: deadline,

      ...overrides,
    };
  }

  it('allows an open event with available seats', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        now,
        false,
      ),
    ).toEqual({
      allowed: true,
      reason: null,
    });
  });

  it('rejects full events', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        now,
        true,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_FULL',
    });
  });

  it('rejects draft events', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          status: EventStatus.DRAFT,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('rejects cancelled events', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          status: EventStatus.CANCELLED,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_CANCELLED',
    });
  });

  it('rejects events with a cancellation timestamp', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          cancelledAt: now,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_CANCELLED',
    });
  });

  it('rejects informational events', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          registrationOpen: false,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('rejects legacy historical events', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          legacyHistorical: true,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('rejects events under material revision freeze', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          registrationFrozenAt: now,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_REVISION_PENDING',
    });
  });

  it('allows registration one millisecond before deadline', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        new Date(deadline.getTime() - 1),
        false,
      ),
    ).toEqual({
      allowed: true,
      reason: null,
    });
  });

  it('rejects registration exactly at deadline', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        deadline,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'REGISTRATION_DEADLINE_PASSED',
    });
  });

  it('rejects registration after deadline', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        new Date(deadline.getTime() + 1),
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'REGISTRATION_DEADLINE_PASSED',
    });
  });

  it('rejects registration exactly at event start', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        startsAt,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('rejects registration after event start', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        new Date(startsAt.getTime() + 1),
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('rejects an event without an exact starting time', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          startsAt: null,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('rejects an event without a registration deadline', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          registrationDeadlineAt: null,
        }),
        now,
        false,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    });
  });

  it('prioritizes deadline closure over capacity', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent(),
        deadline,
        true,
      ),
    ).toEqual({
      allowed: false,
      reason: 'REGISTRATION_DEADLINE_PASSED',
    });
  });

  it('prioritizes revision freeze over capacity', () => {
    expect(
      evaluateRegistrationAvailability(
        createEvent({
          registrationFrozenAt: now,
        }),
        now,
        true,
      ),
    ).toEqual({
      allowed: false,
      reason: 'EVENT_REVISION_PENDING',
    });
  });
});