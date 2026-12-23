import {
  describe,
  expect,
  it,
} from '@jest/globals';

import {
  isRenewalOpeningReminderRelevant,
} from './membership-reminder-eligibility';

describe('Renewal opening reminder relevance', () => {
  const openingAt =
    new Date('2026-12-20T12:00:00.000Z');

  const now =
    new Date('2026-12-23T12:00:00.000Z');

  const former = {
    id: 'membership-1',

    activatedAt:
      new Date('2025-12-01T00:00:00.000Z'),

    expiresAt:
      new Date('2026-12-01T00:00:00.000Z'),
  };

  it('allows a former member at registration opening', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [former],
        openingAt,
        now,
      }),
    ).toBe(true);
  });

  it('rejects a student without membership history', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [],
        openingAt,
        now,
      }),
    ).toBe(false);
  });

  it('rejects a future registration opening', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [former],

        openingAt:
          new Date('2026-12-30T12:00:00.000Z'),

        now,
      }),
    ).toBe(false);
  });

  it('allows the exact opening instant', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [former],
        openingAt,
        now: openingAt,
      }),
    ).toBe(true);
  });

  it('rejects members active at opening', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [
          former,
          {
            id: 'membership-2',

            activatedAt:
              new Date('2026-12-01T00:00:00.000Z'),

            expiresAt:
              new Date('2027-12-01T00:00:00.000Z'),
          },
        ],

        openingAt,
        now,
      }),
    ).toBe(false);
  });

  it('rejects expiry at the exact opening instant', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [
          former,
          {
            id: 'membership-2',

            activatedAt:
              new Date('2026-12-01T00:00:00.000Z'),

            expiresAt: openingAt,
          },
        ],

        openingAt,
        now,
      }),
    ).toBe(false);
  });

  it('rejects membership expiry after registration opened', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [
          former,
          {
            id: 'membership-2',

            activatedAt:
              new Date('2026-12-01T00:00:00.000Z'),

            expiresAt:
              new Date('2026-12-22T12:00:00.000Z'),
          },
        ],

        openingAt,
        now,
      }),
    ).toBe(false);
  });

  it('rejects successful activation after registration opened', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [
          former,
          {
            id: 'membership-2',

            activatedAt:
              new Date('2026-12-21T12:00:00.000Z'),

            expiresAt:
              new Date('2027-12-21T12:00:00.000Z'),
          },
        ],

        openingAt,
        now,
      }),
    ).toBe(false);
  });

  it('rejects historical opening after a subsequent membership ended', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [
          former,
          {
            id: 'membership-2',

            activatedAt:
              new Date('2026-12-21T12:00:00.000Z'),

            expiresAt:
              new Date('2026-12-22T12:00:00.000Z'),
          },
        ],

        openingAt,
        now,
      }),
    ).toBe(false);
  });

  it('allows multiple historical memberships ending before opening', () => {
    expect(
      isRenewalOpeningReminderRelevant({
        memberships: [
          former,
          {
            id: 'membership-2',

            activatedAt:
              new Date('2026-12-01T00:00:00.000Z'),

            expiresAt:
              new Date('2026-12-19T12:00:00.000Z'),
          },
        ],

        openingAt,
        now,
      }),
    ).toBe(true);
  });
});