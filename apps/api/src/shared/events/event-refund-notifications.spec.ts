import { jest } from '@jest/globals';
import type { Prisma } from '../../generated/prisma/client';
import { notifyEventFinancialTransition } from './event-financial-notifications';
import * as transitions from './event-transition-notifications';
import { EVENT_NOTIFICATION_KINDS } from './event-notification-kinds';

afterEach(() => {
  jest.restoreAllMocks();
});
it.each([
  ['WITHDRAWAL_REQUESTED', true, false],
  ['WITHDRAWAL_APPROVED', false, true],
  ['WITHDRAWAL_DECLINED', false, false],
  ['WITHDRAWAL_EXPIRED', false, false],
  ['PAYMENT_REFUND_REQUIRED', true, true],
  ['ONLINE_REFUND_PROCESSING', false, true],
  ['CASH_REFUND_DUE', true, true],
  ['CASH_REFUND_COMPLETED', false, true],
  ['ONLINE_REFUND_COMPLETED', false, true],
  ['ONLINE_REFUND_FAILED', true, true],
  ['REFUND_RECONCILIATION_REQUIRED', true, true],
  ['CANCELLATION_REFUND_REQUIRED', true, true],
] as const)(
  '%s retains transition, recipient policy and most specific target',
  async (kind, admins, hasRefund) => {
    const deliver = jest
      .spyOn(transitions, 'notifyEventTransition')
      .mockResolvedValue(undefined);
    const tx = {
      eventRegistration: {
        findUniqueOrThrow: async () => ({
          id: 'registration',
          eventId: 'event',
          accountId: 'owner',
        }),
      },
    } as unknown as Prisma.TransactionClient;
    const occurredAt = new Date();
    const transitionId = 'internal-operation-secret';
    expect(EVENT_NOTIFICATION_KINDS[kind]).toBe(kind);
    await notifyEventFinancialTransition(tx, {
      kind,
      registrationId: 'registration',
      withdrawalId: 'withdrawal',
      refundId: hasRefund ? 'refund' : undefined,
      transitionId,
      occurredAt,
    });
    expect(deliver).toHaveBeenCalledTimes(1);
    const [, input] = deliver.mock.calls[0];
    expect(input).toMatchObject({
      kind,
      transitionId,
      occurredAt,
      eventId: 'event',
      targetReference: hasRefund
        ? 'event-refund:refund'
        : 'event-withdrawal:withdrawal',
      accountIds: kind === 'WITHDRAWAL_REQUESTED' ? [] : ['owner'],
      includePrimaryAdmins: admins,
    });
    expect(input.title + input.body).not.toContain(transitionId);
    if (kind === 'REFUND_RECONCILIATION_REQUIRED')
      expect(input.body).toMatch(/completion has not been confirmed/i);
    if (kind === 'CANCELLATION_REFUND_REQUIRED')
      expect(input.body).toMatch(/obligation.*cancellation/i);
    if (kind === 'WITHDRAWAL_REQUESTED')
      expect(input.body).not.toMatch(/approved|repaid|completed/i);
  },
);
