import { jest } from '@jest/globals';
import type {
  Membership,
  MembershipApplication,
  Prisma,
} from '../../generated/prisma/client';
import * as persistence from './notification-persistence';
import {
  notifyMembershipApplicationSubmitted as submit,
  notifyMembershipApplicationEnded as end,
  notifyMembershipDeadlineChanged as change,
  notifyPaidMembershipActivated as activate,
  notifyMembersOfClubArchive as archive,
} from './membership-notifications';

const now = new Date('2026-12-22T12:00:00Z');
const later = new Date(now.getTime() + 60000);
const application = {
  id: 'application',
  studentId: 'student',
  clubId: 'club',
  kind: 'ORDINARY',
  feeType: 'FIRST_TIME',
  status: 'PENDING_PAYMENT',
  submittedAt: now,
} as MembershipApplication;
const membership = {
  id: 'membership',
  sourcePaymentId: 'payment',
  sourceApplicationId: application.id,
  studentId: 'student',
  clubId: 'club',
  confirmedPaymentAt: now,
} as Membership;

function fixture(active = true) {
  const findFirst = jest.fn(async () => (active ? { id: 'owner' } : null));
  const tx = {
    account: { findFirst },
    club: {
      findUniqueOrThrow: async () => ({ name: 'Chess', status: 'ACTIVE' }),
    },
  } as unknown as Prisma.TransactionClient;
  const write = jest
    .spyOn(persistence, 'persistNotification')
    .mockImplementation(async () => undefined);
  return { tx, findFirst, write };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Membership producer guards and transition identity', () => {
  it('resolves only the active student linked to the application', async () => {
    const { tx, findFirst, write } = fixture(false);
    await submit(tx, application);
    await activate(tx, { ...application, status: 'PAID' }, membership);
    await end(tx, application, 'EXPIRED', 'TIMEOUT', now);
    await change(tx, application, now, later, now);
    expect(findFirst).toHaveBeenCalledTimes(4);
    for (const args of findFirst.mock.calls) {
      expect(args).toEqual([
        expect.objectContaining({
          where: {
            universityStudentId: 'student',
            role: 'STUDENT',
            status: 'ACTIVE',
          },
        }),
      ]);
    }
    expect(write).not.toHaveBeenCalled();
  });

  it('excludes board onboarding from all ordinary producers', async () => {
    const { tx, findFirst, write } = fixture();
    const board = { ...application, kind: 'BOARD_ONBOARDING' as const };
    await submit(tx, board);
    await end(tx, board, 'CANCELED', 'WITHDRAWN', now);
    await change(tx, board, now, later, now);
    await activate(tx, { ...board, status: 'PAID' }, membership);
    expect(findFirst).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it.each(['EXPIRED', 'CANCELED', 'PAID'] as const)(
    'ignores %s submissions and extensions',
    async (status) => {
      const { tx, write } = fixture();
      await submit(tx, { ...application, status });
      await change(tx, { ...application, status }, now, later, now);
      expect(write).not.toHaveBeenCalled();
    },
  );

  it.each([
    { sourcePaymentId: null },
    { confirmedPaymentAt: null },
    { studentId: 'other' },
    { clubId: 'other' },
    { sourceApplicationId: 'other' },
  ])('rejects inconsistent paid membership %j', async (override) => {
    const { tx, write } = fixture();
    await activate(
      tx,
      { ...application, status: 'PAID' },
      { ...membership, ...override },
    );
    expect(write).not.toHaveBeenCalled();
  });

  it('requires paid status for activation', async () => {
    const { tx, write } = fixture();
    await activate(tx, application, membership);
    expect(write).not.toHaveBeenCalled();
  });

  it('does not announce equal instants or an active club archive', async () => {
    const { tx, write } = fixture();
    const batch = jest.spyOn(persistence, 'persistIndividualNotifications');
    await change(tx, application, now, new Date(now), later);
    await archive(tx, 'club', now);
    expect(write).not.toHaveBeenCalled();
    expect(batch).not.toHaveBeenCalled();
  });

  it('distinguishes repeated real transitions and grace changes from delivery retries', async () => {
    const { tx, write } = fixture();
    const processing = {
      ...application,
      status: 'PAYMENT_PROCESSING' as const,
    };
    await change(tx, processing, now, later, now);
    await change(tx, processing, now, later, new Date(now));
    await change(tx, processing, now, later, later);
    await change(tx, processing, now, later, now, 'PROCESSING_GRACE');
    const keys = write.mock.calls.map(([, input]) =>
      persistence.buildNotificationDedupKey(input),
    );
    expect(keys).toHaveLength(4);
    expect(keys[0]).toBe(keys[1]);
    expect(new Set(keys).size).toBe(3);
  });
});
