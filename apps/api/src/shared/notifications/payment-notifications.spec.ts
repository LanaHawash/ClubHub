import { jest } from '@jest/globals';
import type { Prisma } from '../../generated/prisma/client';
import { notifyPaymentOutcome } from './payment-notifications';
import * as persistence from './notification-persistence';

const input = {
  studentId: 'student',
  paymentId: 'payment',
  attemptId: 'attempt',
  occurredAt: new Date('2026-12-22T12:00:00Z'),
};
function fixture(active = true) {
  const findFirst = jest.fn(async () => (active ? { id: 'owner' } : null));
  const tx = { account: { findFirst } } as unknown as Prisma.TransactionClient;
  const persist = jest
    .spyOn(persistence, 'persistNotification')
    .mockResolvedValue(undefined);
  return { tx, findFirst, persist };
}
afterEach(() => {
  jest.restoreAllMocks();
});
it.each([
  ['RETRYABLE_FAILURE', 'PAYMENT_FAILED', /retry/i],
  ['SIMULATED_TIMEOUT', 'PAYMENT_PROCESSING_TIMEOUT', /timed out/i],
  [
    'LATE_CAPTURE_RECONCILIATION',
    'PAYMENT_RECONCILIATION_REQUIRED',
    /successful payment.*reconciliation/i,
  ],
] as const)(
  'maps %s to a safe, attempt-specific payment notice',
  async (outcome, kind, body) => {
    const { tx, findFirst, persist } = fixture();
    await notifyPaymentOutcome(tx, { ...input, outcome });
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        universityStudentId: input.studentId,
        role: 'STUDENT',
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    expect(persist).toHaveBeenCalledTimes(1);
    const note = persist.mock.calls[0][1];
    expect(note).toMatchObject({
      recipientAccountId: 'owner',
      category: 'PAYMENT',
      kind,
      eventId: null,
      transitionId: 'attempt',
      targetReference: 'payment:payment',
      occurredAt: input.occurredAt,
    });
    expect(note.body).toMatch(body);
    expect(note.body).not.toMatch(
      /token|secret|no money|not charged|providerAttemptRef/i,
    );
  },
);
it('suppresses delivery without an active student', async () => {
  const { tx, persist } = fixture(false);
  await notifyPaymentOutcome(tx, { ...input, outcome: 'RETRYABLE_FAILURE' });
  expect(persist).not.toHaveBeenCalled();
});
it('separates event scope, attempts and late financial transitions but deduplicates replay', async () => {
  const { tx, persist } = fixture();
  const base = { ...input, outcome: 'RETRYABLE_FAILURE' as const };
  for (const data of [
    base,
    { ...base, occurredAt: new Date() },
    { ...base, attemptId: 'next' },
    { ...base, eventId: 'event' },
    { ...base, outcome: 'LATE_CAPTURE_RECONCILIATION' as const },
  ])
    await notifyPaymentOutcome(tx, data);
  const keys = persist.mock.calls.map(([, notice]) =>
    persistence.buildNotificationDedupKey(notice),
  );
  expect(keys[0]).toBe(keys[1]);
  expect(new Set(keys).size).toBe(4);
});
