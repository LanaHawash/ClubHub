import {
  jest,
} from '@jest/globals';

import type {
  Prisma,
} from '../../generated/prisma/client';

import {
  notifyMembershipPaymentReminder,
  notifyEventPaymentReminder,
} from './payment-reminder-notifications';

describe('Payment reminder notification persistence', () => {
  const accountId =
    '00000000-0000-4000-8000-000000000001';

  const applicationId =
    '00000000-0000-4000-8000-000000000002';

  const registrationId =
    '00000000-0000-4000-8000-000000000003';

  const eventId =
    '00000000-0000-4000-8000-000000000004';

  const deadline = new Date(
    '2030-06-10T12:00:00Z',
  );

  const occurredAt = new Date(
    '2030-06-10T00:00:00Z',
  );

  const executeRaw =
    jest.fn<
      (...args: unknown[]) => Promise<number>
    >();

  const tx = {
    $executeRaw: executeRaw,
  } as unknown as Prisma.TransactionClient;

  beforeEach(() => {
    executeRaw.mockReset();

    executeRaw.mockResolvedValue(1);
  });

  function membershipInput() {
    return {
      applicationId,

      recipientAccountId: accountId,

      clubName: 'Chess Club',

      deadline,

      occurredAt,
    };
  }

  function eventInput() {
    return {
      registrationId,

      generation: 1,

      eventId,

      recipientAccountId: accountId,

      eventTitle: 'Chess Tournament',

      deadline,

      occurredAt,
    };
  }

  function serializedCalls(): string {
    return JSON.stringify(
      executeRaw.mock.calls,
    );
  }

  function extractDedupKey(
    callIndex: number,
  ): string {
    const serialized = JSON.stringify(
      executeRaw.mock.calls[callIndex],
    );

    const match = serialized.match(
      /notification:v1:[a-f0-9]{64}/,
    );

    expect(match).not.toBeNull();

    return match![0];
  }

  it('persists membership payment reminder', async () => {
    await notifyMembershipPaymentReminder(
      tx,
      membershipInput(),
    );

    expect(executeRaw).toHaveBeenCalledTimes(
      1,
    );

    expect(serializedCalls()).toContain(
      'MEMBERSHIP_PAYMENT_DUE_24_HOURS',
    );

    expect(serializedCalls()).toContain(
      `membership-application:${applicationId}`,
    );

    expect(serializedCalls()).toContain(
      'Chess Club',
    );
  });

  it('persists event payment reminder', async () => {
    await notifyEventPaymentReminder(
      tx,
      eventInput(),
    );

    expect(executeRaw).toHaveBeenCalledTimes(
      1,
    );

    expect(serializedCalls()).toContain(
      'EVENT_PAYMENT_DUE_24_HOURS',
    );

    expect(serializedCalls()).toContain(
      eventId,
    );

    expect(serializedCalls()).toContain(
      'Chess Tournament',
    );
  });

  it('generates a stable membership occurrence key', async () => {
    await notifyMembershipPaymentReminder(
      tx,
      membershipInput(),
    );

    await notifyMembershipPaymentReminder(
      tx,
      {
        ...membershipInput(),

        occurredAt: new Date(
          occurredAt.getTime() + 1000,
        ),
      },
    );

    expect(
      extractDedupKey(0),
    ).toBe(
      extractDedupKey(1),
    );
  });

  it('changes membership occurrence identity after deadline extension', async () => {
    await notifyMembershipPaymentReminder(
      tx,
      membershipInput(),
    );

    await notifyMembershipPaymentReminder(
      tx,
      {
        ...membershipInput(),

        deadline: new Date(
          deadline.getTime() +
            86400000,
        ),
      },
    );

    expect(
      extractDedupKey(0),
    ).not.toBe(
      extractDedupKey(1),
    );
  });

  it('generates a stable event occurrence key', async () => {
    await notifyEventPaymentReminder(
      tx,
      eventInput(),
    );

    await notifyEventPaymentReminder(
      tx,
      eventInput(),
    );

    expect(
      extractDedupKey(0),
    ).toBe(
      extractDedupKey(1),
    );
  });

  it('changes event occurrence identity for a new registration generation', async () => {
    await notifyEventPaymentReminder(
      tx,
      eventInput(),
    );

    await notifyEventPaymentReminder(
      tx,
      {
        ...eventInput(),

        generation: 2,
      },
    );

    expect(
      extractDedupKey(0),
    ).not.toBe(
      extractDedupKey(1),
    );
  });

  it('changes event occurrence identity after deadline extension', async () => {
    await notifyEventPaymentReminder(
      tx,
      eventInput(),
    );

    await notifyEventPaymentReminder(
      tx,
      {
        ...eventInput(),

        deadline: new Date(
          deadline.getTime() +
            86400000,
        ),
      },
    );

    expect(
      extractDedupKey(0),
    ).not.toBe(
      extractDedupKey(1),
    );
  });

  it('keeps membership and event occurrence identities separate', async () => {
    await notifyMembershipPaymentReminder(
      tx,
      membershipInput(),
    );

    await notifyEventPaymentReminder(
      tx,
      eventInput(),
    );

    expect(
      extractDedupKey(0),
    ).not.toBe(
      extractDedupKey(1),
    );
  });
});