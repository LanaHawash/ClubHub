import { createHash } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client';
import { notifyPendingCapacityReached } from './event-capacity-notifications';
import { persistIndividualEventNotifications } from './event-notification-persistence';

const now = new Date('2026-12-10T12:00:00Z');

it.each([0, 1, 10, 100, 500, 1000])(
  'delivers capacity notices with bounded calls for %i recipients',
  async (count) => {
    const registrations = Array.from({ length: count }, (_, i) => ({
      id: `registration-${i}`,
      accountId: `account-${i}`,
    }));
    const findMany = jest.fn().mockResolvedValue(registrations);
    const executeRaw = jest.fn().mockResolvedValue(count);
    const tx = {
      eventRegistration: { findMany },
      $executeRaw: executeRaw,
    } as unknown as Prisma.TransactionClient;
    await notifyPendingCapacityReached(tx, 'event', 'full', now);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        eventId: 'event',
        status: 'PENDING_PAYMENT',
        participationType: 'ATTENDEE',
        account: {
          role: 'STUDENT',
          status: 'ACTIVE',
          universityStudentId: { not: null },
        },
      },
      select: { id: true, accountId: true },
      orderBy: { id: 'asc' },
    });
    expect(executeRaw).toHaveBeenCalledTimes(count ? 1 : 0);
    if (count) {
      const [
  sql,
  recipients,
  contexts,
  contextClubIds,
  events,
  kinds,
  ,
  ,
  targets,
  keys,
  timestamps,
] = executeRaw.mock.calls[0];
      expect(sql.join('?')).toContain("WHERE account.status = 'ACTIVE'");
      expect(sql.join('?')).toContain('ON CONFLICT ("dedupKey") DO NOTHING');
      expect(recipients).toHaveLength(count);
      expect(contexts).toEqual(Array(count).fill('PERSONAL'));

expect(contextClubIds).toEqual(
  Array(count).fill(null),
);
      expect(keys).toEqual(
        [...keys].sort((left, right) => left.localeCompare(right)),
      );
      for (const registration of registrations) {
        const digest = createHash('sha256')
          .update(
            JSON.stringify([
  registration.accountId,
  'event',
  'PAYMENT_CAPACITY_INVALIDATED',
  'capacity:full',
  'PERSONAL',
  null,
]),
          )
          .digest('hex');
        const i = recipients.indexOf(registration.accountId);
        expect(i).toBeGreaterThanOrEqual(0);
        expect([
          events[i],
          kinds[i],
          timestamps[i],
          targets[i],
          keys[i],
        ]).toEqual([
          'event',
          'PAYMENT_CAPACITY_INVALIDATED',
          now,
          `event-registration:${registration.id}`,
          `event-notification:v2:${digest}`,
        ]);
      }
    }
  },
);

it('keeps the first individualized payload for a duplicate durable identity', async () => {
  const executeRaw = jest.fn().mockResolvedValue(1);
  const tx = {
    $executeRaw: executeRaw,
  } as unknown as Prisma.TransactionClient;
  const original = {
    recipientAccountId: 'account',
    eventId: 'event',
    kind: 'PAYMENT_CAPACITY_INVALIDATED',
    transitionId: 'full',
    title: 'original',
    body: 'first',
    targetReference: 'event-registration:first',
    occurredAt: now,
  } as const;
  await persistIndividualEventNotifications(tx, [
    original,
    {
      ...original,
      title: 'retry',
      targetReference: 'event-registration:retry',
    },
  ]);
  expect(executeRaw).toHaveBeenCalledTimes(1);
 const [
  ,
  recipients,
  ,
  ,
  ,
  ,
  titles,
  bodies,
  targets,
  keys,
] = executeRaw.mock.calls[0];
  expect([recipients, titles, bodies, targets]).toEqual([
    [original.recipientAccountId],
    [original.title],
    [original.body],
    [original.targetReference],
  ]);
  expect(keys).toHaveLength(1);
});
