import {
  isMembershipExpiryReminderRelevant,
} from './membership-reminder-eligibility';

describe('isMembershipExpiryReminderRelevant', () => {
  const membership = {
    id: 'original',
    activatedAt: new Date('2026-01-15T12:00:00Z'),
    expiresAt: new Date('2027-01-15T12:00:00Z'),
  };

  const beforeExpiry = new Date(
    '2027-01-14T12:00:00Z',
  );

  const afterExpiry = new Date(
    '2027-01-16T12:00:00Z',
  );

  const renewal = {
    id: 'renewal',
    activatedAt: membership.expiresAt,
    expiresAt: new Date('2028-01-15T12:00:00Z'),
  };

  it('allows an upcoming expiry without renewal', () => {
    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership],
      beforeExpiry,
    )).toBe(true);
  });

  it('allows effective expiry without renewal', () => {
    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership],
      afterExpiry,
    )).toBe(true);
  });

  it('allows expiry at the exact boundary', () => {
    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership],
      membership.expiresAt,
    )).toBe(true);
  });

  it('suppresses reminders for upcoming memberships', () => {
    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership],
      new Date('2026-01-14T12:00:00Z'),
    )).toBe(false);
  });

  it('suppresses upcoming expiry with consecutive renewal', () => {
    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership, renewal],
      beforeExpiry,
    )).toBe(false);
  });

  it('suppresses effective expiry with consecutive renewal', () => {
    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership, renewal],
      membership.expiresAt,
    )).toBe(false);
  });

  it('suppresses expiry with overlapping coverage', () => {
    const overlapping = {
      ...renewal,
      activatedAt: beforeExpiry,
    };

    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership, overlapping],
      beforeExpiry,
    )).toBe(false);
  });

  it('allows expiry when future coverage has a gap', () => {
    const futureMembership = {
      ...renewal,
      activatedAt: new Date(
        membership.expiresAt.getTime() + 1,
      ),
    };

    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership, futureMembership],
      beforeExpiry,
    )).toBe(true);
  });

  it('suppresses historical expiry after reactivation', () => {
    const reactivated = {
      ...renewal,
      activatedAt: new Date(
        membership.expiresAt.getTime() + 1000,
      ),
    };

    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership, reactivated],
      afterExpiry,
    )).toBe(false);
  });

  it('ignores earlier expired membership records', () => {
    const previous = {
      id: 'previous',
      activatedAt: new Date('2025-01-15T12:00:00Z'),
      expiresAt: membership.activatedAt,
    };

    expect(isMembershipExpiryReminderRelevant(
      membership,
      [previous, membership],
      beforeExpiry,
    )).toBe(true);
  });

  it('suppresses an older expiry after a later membership has ended', () => {
    const subsequent = {
      ...renewal,
      activatedAt: new Date('2027-02-01T12:00:00Z'),
      expiresAt: new Date('2028-02-01T12:00:00Z'),
    };

    expect(isMembershipExpiryReminderRelevant(
      membership,
      [membership, subsequent],
      new Date('2028-02-02T12:00:00Z'),
    )).toBe(false);
  });
});