import type { EventRegistration, Prisma } from '../../generated/prisma/client';
import {
  resolveEventInvitationKind,
  type EventInvitationEligibilityEvent,
} from './event-invitation-eligibility';
import { notifyRegistrationTransition } from './event-registration-notifications';
import { revokeRegistrationInvitations } from './event-invitation-lifecycle';

const now = new Date('2026-12-22T12:00:00Z');
const published: EventInvitationEligibilityEvent = {
  status: 'PUBLISHED',
  deliveryMode: 'ONLINE',
  registrationOpen: true,
  legacyHistorical: false,
  issuesCertificate: false,
  cancelledAt: null,
};
it.each(['PENDING_PAYMENT', 'CANCELLED', 'EXPIRED'] as const)(
  'cannot issue credentials to %s participation',
  (status) => {
    expect(resolveEventInvitationKind(published, { status })).toBeNull();
  },
);
it.each<Partial<EventInvitationEligibilityEvent>>([
  { status: 'DRAFT' },
  { legacyHistorical: true },
  { cancelledAt: now },
  { registrationOpen: false },
  { deliveryMode: 'IN_PERSON' },
  { deliveryMode: null },
])('rejects unavailable invitation context %j', (patch) => {
  expect(
    resolveEventInvitationKind(
      { ...published, ...patch },
      { status: 'CONFIRMED' },
    ),
  ).toBeNull();
});
it('distinguishes physical certificate credentials from online access', () => {
  expect(
    resolveEventInvitationKind(
      { ...published, deliveryMode: 'IN_PERSON', issuesCertificate: true },
      { status: 'CONFIRMED' },
    ),
  ).toBe('QR');
  expect(resolveEventInvitationKind(published, { status: 'CONFIRMED' })).toBe(
    'ONLINE',
  );
});
it.each(['VOLUNTARY_WITHDRAWAL', 'MATERIAL_CHANGE_WITHDRAWAL'] as const)(
  'combines %s with paid settlement only',
  async (endReason) => {
    const write = jest.fn();
    const tx = {
      account: { findFirst: async () => ({ id: 'owner' }) },
      eventNotification: { createMany: write },
    } as unknown as Prisma.TransactionClient;
    const registration = {
      id: 'r',
      eventId: 'e',
      accountId: 'owner',
      status: 'CANCELLED',
      endReason,
      paymentStatus: 'REFUNDED',
    } as EventRegistration;
    const input = {
      registration,
      kind: 'CANCELLED' as const,
      transitionId: 'history',
      occurredAt: now,
    };
    await notifyRegistrationTransition(tx, input);
    expect(write).not.toHaveBeenCalled();
    await notifyRegistrationTransition(tx, {
      ...input,
      registration: { ...registration, paymentStatus: 'NOT_REQUIRED' },
    });
    expect(write).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: [
        expect.objectContaining({
          recipientAccountId: 'owner',
          kind: 'WITHDRAWAL_COMPLETED',
          targetReference: 'event-registration:r',
        }),
      ],
    });
  },
);
it('a lost revocation race cannot emit an extra notice', async () => {
  const updateMany = jest.fn().mockResolvedValue({ count: 0 });
  const tx = {
    eventInvitation: {
      findMany: async () => [
        {
          id: 'old',
          eventId: 'event',
          registrationId: 'r',
          registration: { accountId: 'owner' },
        },
      ],
      updateMany,
    },
  } as unknown as Prisma.TransactionClient;
  await revokeRegistrationInvitations(tx, 'r', now, 1);
  expect(updateMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: 'old', revokedAt: null } }),
  );
});
it('suppresses routine removal before recipient lookup', async () => {
  const lookup = jest.fn();
  await notifyRegistrationTransition(
    { account: { findFirst: lookup } } as unknown as Prisma.TransactionClient,
    {
      registration: { participationType: 'ORGANIZER' } as EventRegistration,
      kind: 'REVOKED',
      transitionId: 'removed',
      occurredAt: now,
    },
  );
  expect(lookup).not.toHaveBeenCalled();
});
