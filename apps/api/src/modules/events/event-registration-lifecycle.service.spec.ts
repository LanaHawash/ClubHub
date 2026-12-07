import {
  EventRegistrationHistoryKind,
} from '../../generated/prisma/client';

import {
  buildRegistrationTransitionKey,
} from './event-registration-lifecycle.service';

describe('buildRegistrationTransitionKey', () => {
  const registrationId =
    '90000000-0000-4000-8000-000000000001';

  it('creates a deterministic transition key', () => {
    expect(
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CREATED,
      ),
    ).toBe(
      `event-registration:${registrationId}:1:CREATED`,
    );
  });

  it('returns the same key for an identical retry', () => {
    const first =
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CONFIRMED,
      );

    const second =
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CONFIRMED,
      );

    expect(first).toBe(second);
  });

  it('distinguishes different generations', () => {
    expect(
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CREATED,
      ),
    ).not.toBe(
      buildRegistrationTransitionKey(
        registrationId,

        2,

        EventRegistrationHistoryKind.CREATED,
      ),
    );
  });

  it('distinguishes different lifecycle transitions', () => {
    expect(
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CREATED,
      ),
    ).not.toBe(
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CONFIRMED,
      ),
    );
  });

  it('distinguishes different registrations', () => {
    expect(
      buildRegistrationTransitionKey(
        registrationId,

        1,

        EventRegistrationHistoryKind.CREATED,
      ),
    ).not.toBe(
      buildRegistrationTransitionKey(
        '90000000-0000-4000-8000-000000000002',

        1,

        EventRegistrationHistoryKind.CREATED,
      ),
    );
  });
});