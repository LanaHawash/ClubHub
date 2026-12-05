import {
  EventStatus,
} from '../../generated/prisma/client';

import {
  getPublicEventPeriod,

  hasEventEnded,

  getEventRegistrationState,
} from './event-public-state';

describe('Public event scheduling and registration state', () => {
  const now =
    new Date(
      '2026-12-10T10:00:00.000Z',
    );

  function event(
    overrides: Record<string, unknown> = {},
  ) {
    return {
      status:
        EventStatus.PUBLISHED,

      startsAt:
        new Date(
          '2026-12-10T12:00:00.000Z',
        ),

      endsAt:
        new Date(
          '2026-12-10T14:00:00.000Z',
        ),

      startDate:
        new Date(
          '2026-12-10T00:00:00.000Z',
        ),

      endDate:
        new Date(
          '2026-12-10T00:00:00.000Z',
        ),

      registrationOpen: true,

      registrationDeadlineAt:
        new Date(
          '2026-12-10T11:00:00.000Z',
        ),

      legacyHistorical: false,

      ...overrides,
    };
  }

  it('classifies an exact future start as upcoming', () => {
    expect(
      getPublicEventPeriod(
        event(),

        now,
      ),
    ).toBe('upcoming');
  });

  it('classifies an event as past at its exact start', () => {
    expect(
      getPublicEventPeriod(
        event({
          startsAt: now,
        }),

        now,
      ),
    ).toBe('past');
  });

  it('distinguishes an ongoing event from an ended event', () => {
    const ongoing = event({
      startsAt:
        new Date(
          '2026-12-10T09:00:00Z',
        ),
    });

    expect(
      getPublicEventPeriod(
        ongoing,

        now,
      ),
    ).toBe('past');

    expect(
      hasEventEnded(
        ongoing,

        now,
      ),
    ).toBe(false);
  });

  it('considers an exact end boundary as ended', () => {
    expect(
      hasEventEnded(
        event({
          endsAt: now,
        }),

        now,
      ),
    ).toBe(true);
  });

  it('uses Hebron local date for historical events without exact timestamps', () => {
    const localMidnight =
      new Date(
        '2026-12-10T22:00:00Z',
      );

    expect(
      getPublicEventPeriod(
        event({
          startsAt: null,
        }),

        localMidnight,
      ),
    ).toBe('past');
  });

  it('keeps a date-only end valid until the following local midnight', () => {
    const dateOnly = event({
      endsAt: null,
    });

    expect(
      hasEventEnded(
        dateOnly,

        new Date(
          '2026-12-10T21:59:59Z',
        ),
      ),
    ).toBe(false);

    expect(
      hasEventEnded(
        dateOnly,

        new Date(
          '2026-12-10T22:00:00Z',
        ),
      ),
    ).toBe(true);
  });

  it('uses the start boundary when no end is provided', () => {
    expect(
      hasEventEnded(
        event({
          startsAt: now,

          endsAt: null,

          endDate: null,
        }),

        now,
      ),
    ).toBe(true);
  });

  it('returns OPEN before registration deadline', () => {
    expect(
      getEventRegistrationState(
        event(),

        now,
      ),
    ).toBe('OPEN');
  });

  it('closes registration at the exact deadline', () => {
    expect(
      getEventRegistrationState(
        event({
          registrationDeadlineAt: now,
        }),

        now,
      ),
    ).toBe('CLOSED');
  });

  it('closes registration when the event begins', () => {
    expect(
      getEventRegistrationState(
        event({
          startsAt: now,
        }),

        now,
      ),
    ).toBe('CLOSED');
  });

  it('returns NOT_REQUIRED for informational events', () => {
    expect(
      getEventRegistrationState(
        event({
          registrationOpen: false,
        }),

        now,
      ),
    ).toBe('NOT_REQUIRED');
  });

  it('returns UNAVAILABLE for unpublished events', () => {
    expect(
      getEventRegistrationState(
        event({
          status:
            EventStatus.DRAFT,
        }),

        now,
      ),
    ).toBe('UNAVAILABLE');
  });

  it('does not invent registration availability for incomplete legacy events', () => {
    expect(
      getEventRegistrationState(
        event({
          startsAt: null,

          registrationDeadlineAt: null,

          legacyHistorical: true,
        }),

        now,
      ),
    ).toBe('UNAVAILABLE');
  });
});