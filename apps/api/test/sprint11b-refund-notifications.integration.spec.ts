import { EventOrganizerParticipationService } from '../src/modules/events/event-organizer-participation.service';
import { EventRegistrationLifecycleService } from '../src/modules/events/event-registration-lifecycle.service';
import { EventCancellationService } from '../src/modules/events/event-cancellation.service';
import { EventRefundProviderEventsService } from '../src/modules/payments/event-refund-provider-events.service';
import { EventOnlineRefundsService } from '../src/modules/payments/event-online-refunds.service';
import { EventRefundsService } from '../src/modules/payments/event-refunds.service';
import { EventWithdrawalExpirationService } from '../src/modules/payments/event-withdrawal-expiration.service';
import * as financial from '../src/shared/events/event-financial-notifications';
import type { EventRefund } from '../src/generated/prisma/client';
import { EventPaymentsService } from '../src/modules/payments/event-payments.service';
import { EventWithdrawalsService } from '../src/modules/events/event-withdrawals.service';
import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { ClubsService } from '../src/modules/clubs/clubs.service';
import { PaymentProviderEventsService } from '../src/modules/payments/payment-provider-events.service';
import { SimulatedPaymentProvider } from '../src/modules/payments/providers/simulated-payment.provider';
import { EventRegistrationsService } from '../src/modules/events/event-registrations.service';
import { EventOnlinePaymentsService } from '../src/modules/payments/event-online-payments.service';
import { buildEventNotificationDedupKey } from '../src/shared/events/event-notification-persistence';
import type { EventNotificationKind } from '../src/shared/events/event-notification-kinds';
import { createStudents, eventData } from './helpers/notification-fixtures';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

jest.setTimeout(30000);
const minute = 60000;
const time = (minutes: number) => new Date(Date.now() + minutes * minute);
const config = new ConfigService({
  SIMULATED_PAYMENT_WEBHOOK_SECRET: randomUUID(),
  NODE_ENV: 'test',
  ENABLE_PAYMENT_SIMULATION: 'true',
  ENABLE_AUTOMATIC_PAYMENT_SIMULATION: 'true',
});
const provider = new SimulatedPaymentProvider(config);
let app: INestApplication;
let db: PrismaService;
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SimulatedPaymentProvider)
    .useValue(provider)
    .compile();
  app = trackTestDatabaseResource(module.createNestApplication(), (a) =>
    a.close(),
  );
  db = app.get(PrismaService);
  await assertConnectedTestDatabase(db);
});
afterEach(() => {
  jest.restoreAllMocks();
});
afterAll(async () => {
  await closeTestDatabaseResource(app);
});

async function club() {
  const id = randomUUID();
  return app.get(ClubsService).create({
    name: 'Payment ' + id,
    description: 'Payment notification tests',
    contactEmail: id + '@example.com',
    classification: 'GENERAL',
    labelIds: [],
    newLabels: [],
    boardMembers: [],
    administrators: [],
    membership: {
      registrationMode: 'ALWAYS_OPEN',
      firstTimeFee: '30.00',
      renewalFee: '20.00',
      currency: 'ILS',
    },
  });
}
async function owner() {
  const { accounts } = await createStudents(db, 1);
  return accounts[0].id;
}
const attemptById = (id: string) =>
  db.paymentAttempt.findUniqueOrThrow({
    where: { id },
    include: { payment: true },
  });
const registration = (id: string) =>
  db.eventRegistration.findUniqueOrThrow({ where: { id } });
async function callback(
  id: string,
  outcome: 'SUCCEEDED' | 'FAILED' | 'UNKNOWN',
) {
  const a = await attemptById(id);
  const event = provider.createSignedEvent({
    outcome,
    providerAttemptRef: a.providerAttemptRef!,
    amount: a.payment.amount.toFixed(2),
    currency: a.payment.currency,
    occurredAt: (
      await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`
    )[0].now,
  });
  const send = () =>
    app.get(PaymentProviderEventsService).processSignedEvent(event);
  await send();
  await send();
}
async function eventFixture(capacity = 10) {
  const event = await db.event.create({
    data: {
      ...eventData((await club()).id, 'Payment ' + randomUUID()),
      startDate: time(5 * 1440),
      endDate: time(6 * 1440),
      endsAt: time(6 * 1440),
      publishedAt: time(-60),
      startsAt: time(5 * 1440),
      registrationDeadlineAt: time(2 * 1440),
      deliveryMode: 'ONLINE',
      isFree: false,
      memberFee: '10.00',
      nonMemberFee: '20.00',
      capacity,
    },
  });
  return event.id;
}
async function register(eventId: string, account?: string) {
  const recipient = account ?? (await owner());
  const r = await app
    .get(EventRegistrationsService)
    .register(eventId, recipient);
  const current = await registration(r.id);
  expect(current.status).toBe('PENDING_PAYMENT');
  return {
    account: recipient,
    id: r.id,
    eventId,
    generation: current.generation,
  };
}
type Attendee = Awaited<ReturnType<typeof register>>;
async function online(f: Attendee) {
  const result = await app
    .get(EventOnlinePaymentsService)
    .initiateOnlinePayment(f.account, f.id);
  return result.attemptId;
}
async function assignPrimaryAdmin(f: Attendee) {
  const { clubId } = await db.event.findUniqueOrThrow({
    where: { id: f.eventId },
  });
  const {
    accounts: [admin],
  } = await createStudents(db, 1);
  const deanship = await db.account.create({
    data: {
      email: randomUUID() + '@example.com',
      passwordHash: 'fixture',
      role: 'DEANSHIP',
      status: 'ACTIVE',
    },
  });
  const startDate = time(-1440);
  await db.membership.create({
    data: {
      clubId,
      studentId: admin.universityStudentId,
      activatedAt: startDate,
      expiresAt: time(364 * 1440),
    },
  });
  const seat = await db.boardAppointment.create({
    data: {
      clubId,
      studentId: admin.universityStudentId,
      position: 'President',
      startDate,
      endDate: time(180 * 1440),
    },
  });
  await app
    .get(ClubAdminAssignmentsService)
    .assignAdmin(
      clubId,
      { boardAppointmentId: seat.id, position: 'PRESIDENT' },
      deanship.id,
    );
  return { ...admin, dean: deanship.id };
}
const clock = async () =>
  (await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;
const read = (paymentId: string) =>
  db.eventRefund.findUniqueOrThrow({ where: { paymentId } });
const payment = (id: string) => db.payment.findUniqueOrThrow({ where: { id } });
async function fixture(cash = false, pending = false) {
  const f = await register(await eventFixture());
  const admin = await assignPrimaryAdmin(f);
  let paymentId: string;
  let attemptId: string | undefined;
  if (cash) {
    const service = app.get(EventPaymentsService);
    paymentId = (await service.selectCashPayment(f.account, f.id)).payment.id;
    await service.confirmCashPayment(admin.id, f.eventId, paymentId, true);
  } else {
    attemptId = await online(f);
    paymentId = (await attemptById(attemptId)).paymentId;
    if (!pending) await callback(attemptId, 'SUCCEEDED');
  }
  return { ...f, admin: admin.id, dean: admin.dean, paymentId, attemptId };
}
type F = Awaited<ReturnType<typeof fixture>>;
const cancel = (f: F) =>
  app
    .get(EventCancellationService)
    .cancelDirectly(f.eventId, f.dean, 'Venue unavailable');
const requestWithdrawal = (f: F) =>
  app
    .get(EventWithdrawalsService)
    .requestWithdrawal(f.id, f.account, 'Schedule conflict');
const decide = (f: F, id: string, choice: 'APPROVE' | 'DECLINE') =>
  app
    .get(EventWithdrawalsService)
    .decideWithdrawal(f.eventId, id, f.admin, choice, 'Reviewed request');
async function approve(f: F) {
  const w = await requestWithdrawal(f);
  await decide(f, w.id, 'APPROVE');
  return read(f.paymentId);
}
const notices = (f: F, kind: EventNotificationKind) =>
  db.eventNotification.findMany({ where: { eventId: f.eventId, kind } });
async function expectedRefundNotificationContext(
  f: F,
  recipientAccountId: string,
): Promise<{
  context: 'PERSONAL' | 'CLUB_ADMIN';
  contextClubId: string | null;
}> {
  if (recipientAccountId === f.account) {
    return {
      context: 'PERSONAL',
      contextClubId: null,
    };
  }

  expect(recipientAccountId).toBe(f.admin);

  const event = await db.event.findUniqueOrThrow({
    where: { id: f.eventId },
    select: { clubId: true },
  });

  return {
    context: 'CLUB_ADMIN',
    contextClubId: event.clubId,
  };
}
async function notice(
  f: F,
  kind: EventNotificationKind,
  key: string,
  target: string,
  recipients = [f.account],
) {
  const notes = await notices(f, kind);

  expect(notes.map((n) => n.recipientAccountId).sort()).toEqual(
    [...recipients].sort(),
  );

  for (const n of notes) {
    const expectedContext =
      await expectedRefundNotificationContext(
        f,
        n.recipientAccountId,
      );

    expect(n).toMatchObject({
      ...expectedContext,
      category: 'EVENT',
      targetReference: target,
      deletedAt: null,
      dedupKey: buildEventNotificationDedupKey({
        recipientAccountId: n.recipientAccountId,
        ...expectedContext,
        eventId: f.eventId,
        kind,
        transitionId: key,
      }),
    });

    expect(n.title + n.body).not.toMatch(
      /providerRefundRef|operationId|secret|signature|payload|internal|settlement state|entitlement evidence|approved material revision|not in a refundable/i,
    );
  }

  return notes;
}
const refundTarget = (r: EventRefund) => 'event-refund:' + r.id;
const both = (f: F) => [f.account, f.admin];
async function signed(
  r: EventRefund,
  outcome: 'FAILED' | 'SUCCEEDED' | 'UNKNOWN' = 'SUCCEEDED',
) {
  expect(r.providerRefundRef).toBeTruthy();
  expect(r.currentOperationId).toBeTruthy();
  const event = provider.createSignedRefundEvent({
    operationId: r.currentOperationId!,
    providerRefundRef: r.providerRefundRef!,
    amount: r.amount.toFixed(2),
    currency: r.currency,
    outcome,
    occurredAt: await clock(),
  });
  const send = () =>
    app.get(EventRefundProviderEventsService).processSignedEvent(event);
  return send;
}
const expire = (f: F) =>
  app.get(EventWithdrawalExpirationService).expireEventWithdrawals(f.eventId);
async function due(f: F) {
  await db.event.update({
    where: { id: f.eventId },
    data: { registrationDeadlineAt: time(-1) },
  });
}
const recon = 'REFUND_RECONCILIATION_REQUIRED';
const cancelled = 'CANCELLATION_REFUND_REQUIRED';
it('submission is actionable by primary admins only; refusal leaves the seat and payment intact', async () => {
  const f = await fixture(true);
  const w = await requestWithdrawal(f);
  const target = 'event-withdrawal:' + w.id;
  const [n] = await notice(f, 'WITHDRAWAL_REQUESTED', w.id, target, [f.admin]);
  expect(n.body).not.toMatch(/approved|repaid|refunded|completed/i);
  await decide(f, w.id, 'DECLINE');
  await notice(f, 'WITHDRAWAL_DECLINED', w.id, target);
  expect((await payment(f.paymentId)).status).toBe('CONFIRMED');
  expect((await registration(f.id)).status).toBe('CONFIRMED');
  expect(
    await db.eventRefund.count({ where: { paymentId: f.paymentId } }),
  ).toBe(0);
});
it('expires an undecided voluntary request once', async () => {
  const f = await fixture(true);
  const w = await requestWithdrawal(f);
  await due(f);
  expect(await expire(f)).toBe(1);
  expect(await expire(f)).toBe(0);
  await notice(f, 'WITHDRAWAL_EXPIRED', w.id, 'event-withdrawal:' + w.id);
});
it('cash approval, entitlement and repayment target the authoritative refund', async () => {
  const f = await fixture(true);
  const r = await approve(f);
  expect(r.status).toBe('REQUIRED');
  await notice(
    f,
    'WITHDRAWAL_APPROVED',
    r.withdrawalRequestId!,
    refundTarget(r),
  );
  await notice(f, 'CASH_REFUND_DUE', r.id, refundTarget(r), both(f));
  await app
    .get(EventRefundsService)
    .confirmCashRefund(f.eventId, r.id, f.admin);
  await notice(f, 'CASH_REFUND_COMPLETED', r.id, refundTarget(r));
  expect((await payment(f.paymentId)).status).toBe('REFUNDED');
  expect((await registration(f.id)).status).toBe('CANCELLED');
  expect((await read(f.paymentId)).status).toBe('COMPLETED');
});
it('online failure, authorized retry, stale outcomes, unresolved operation and successful replay', async () => {
  const f = await fixture();
  const r = await approve(f);
  expect(r.status).toBe('PROCESSING');
  await notice(
    f,
    'WITHDRAWAL_APPROVED',
    r.withdrawalRequestId!,
    refundTarget(r),
  );
  await notice(
    f,
    'ONLINE_REFUND_PROCESSING',
    r.currentOperationId!,
    refundTarget(r),
  );
  const failure = await signed(r, 'FAILED');
  await failure();
  await failure();
  await notice(
    f,
    'ONLINE_REFUND_FAILED',
    r.currentOperationId!,
    refundTarget(r),
    both(f),
  );
  expect((await read(f.paymentId)).status).toBe('FAILED');
  expect((await registration(f.id)).status).toBe('CONFIRMED');
  const service = app.get(EventOnlineRefundsService);
  await expect(
    service.initiateOrRetryRefund(f.eventId, r.id, f.account),
  ).rejects.toThrow();
  await service.initiateOrRetryRefund(f.eventId, r.id, f.admin);
  const next = await read(f.paymentId);
  expect(next.currentOperationId).not.toBe(r.currentOperationId);
  expect(await notices(f, 'ONLINE_REFUND_PROCESSING')).toHaveLength(2);
  for (const outcome of ['FAILED', 'UNKNOWN'] as const) {
    expect((await (await signed(r, outcome))()).eventStatus).toBe('IGNORED');
    expect(await read(f.paymentId)).toEqual(next);
  }
  await (
    await signed(next, 'UNKNOWN')
  )();
  expect((await read(f.paymentId)).status).toBe('PROCESSING');
  expect((await payment(f.paymentId)).status).toBe('CONFIRMED');
  expect(await notices(f, 'ONLINE_REFUND_FAILED')).toHaveLength(2);
  expect(await notices(f, 'ONLINE_REFUND_COMPLETED')).toEqual([]);
  const complete = await signed(next);
  await complete();
  await complete();
  await notice(f, 'ONLINE_REFUND_COMPLETED', r.id, refundTarget(r));
  expect(await notices(f, recon)).toEqual([]);
  expect((await payment(f.paymentId)).status).toBe('REFUNDED');
  expect((await read(f.paymentId)).status).toBe('COMPLETED');
});

// Introduce one inconsistent fixture at a time after a genuine authorized initiation.
const blockers = [
  ['settlement', 'Refund is not in a provider settlement state.'],
  ['payment', 'Original payment is not in a refundable state.'],
  [
    'attendance',
    'Attendance withdrawal refund lifecycle requires reconciliation.',
  ],
  ['evidence', 'Material-change refund entitlement evidence is invalid.'],
  [
    'revision',
    'The refund does not reference an applicable approved material revision.',
  ],
] as const;
async function block(
  f: F,
  r: EventRefund,
  branch: (typeof blockers)[number][0],
) {
  const where = { id: r.id };
  const w = { id: r.withdrawalRequestId! };
  switch (branch) {
    case 'settlement':
      await db.eventRefund.update({ where, data: { status: 'REQUIRED' } });
      return () =>
        db.eventRefund.update({ where, data: { status: 'PROCESSING' } });
    case 'payment':
      await db.payment.update({
        where: { id: f.paymentId },
        data: { status: 'FAILED' },
      });
      return () =>
        db.payment.update({
          where: { id: f.paymentId },
          data: { status: 'CONFIRMED' },
        });
    case 'attendance':
      await db.eventWithdrawalRequest.update({
        where: w,
        data: { status: 'REQUESTED' },
      });
      return () =>
        db.eventWithdrawalRequest.update({
          where: w,
          data: { status: 'APPROVED' },
        });
    default: {
      const withdrawal = await db.eventWithdrawalRequest.findUniqueOrThrow({
        where: w,
      });
      const rev = await db.eventRevision.create({
        data: {
          eventId: f.eventId,
          baseRevision: 1,
          proposedRevision: 2,
          round: 1,
          snapshot: {},
          state: branch === 'revision' ? 'DRAFT' : 'APPLIED',
          resolvedAt: withdrawal.requestedAt,
          createdById: f.admin,
        },
      });
      await db.eventRefund.update({
        where,
        data: { reason: 'MATERIAL_CHANGE' },
      });
      await db.eventWithdrawalRequest.update({
        where: w,
        data: {
          kind: 'MATERIAL_CHANGE',
          revisionId: rev.id,
          decidedById: branch === 'revision' ? f.account : f.admin,
        },
      });
      return async () => {
        await db.eventWithdrawalRequest.update({
          where: w,
          data: { decidedById: f.account },
        });
        await db.eventRevision.update({
          where: { id: rev.id },
          data: { state: 'APPLIED' },
        });
      };
    }
  }
}
function ledgers(f: F) {
  return db.paymentProviderEvent.findMany({
    where: { paymentAttemptId: f.attemptId!, outcome: 'REFUND_SUCCEEDED' },
  });
}
it.each(blockers)(
  'reconciles %s through the original signed event and ledger',
  async (branch, note) => {
    const f = await fixture();
    const r = await approve(f);
    const send = await signed(r);
    const repair = await block(f, r, branch);
    const blocked = await read(f.paymentId);
    for (let i = 0; i < 2; i++)
      expect((await send()).eventStatus).toBe('RECONCILIATION_REQUIRED');
    const ledger = await ledgers(f);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      status: 'RECONCILIATION_REQUIRED',
      processingNote: note,
    });
    expect(await read(f.paymentId)).toEqual(blocked);
      const messages = await notice(
      f,
      recon,
      r.id,
      refundTarget(r),
      both(f),
    );
    for (const message of messages) {
      for (const value of [
        r.currentOperationId!,
        r.providerRefundRef!,
        ledger[0].payloadDigest,
        note,
      ]) {
        expect(message.title + message.body).not.toContain(value);
      }
    }
    expect(await notices(f, 'ONLINE_REFUND_COMPLETED')).toEqual([]);
    await repair();
    expect((await send()).eventStatus).toBe('APPLIED');
    await send();
    expect(await ledgers(f)).toEqual([
      expect.objectContaining({ id: ledger[0].id, status: 'APPLIED' }),
    ]);
       await notice(f, recon, r.id, refundTarget(r), both(f));
    await notice(f, 'ONLINE_REFUND_COMPLETED', r.id, refundTarget(r));
    expect((await payment(f.paymentId)).status).toBe('REFUNDED');
    expect((await read(f.paymentId)).status).toBe('COMPLETED');
  },
);
it('deduplicates reconciliation notices across distinct provider events for one refund obligation', async () => {
  const f = await fixture();
  const r = await approve(f);

  await block(f, r, 'settlement');

  for (let i = 0; i < 2; i++) {
    expect((await (await signed(r))()).eventStatus).toBe(
      'RECONCILIATION_REQUIRED',
    );
  }

  const entries = await ledgers(f);

  expect(entries).toHaveLength(2);

  expect(new Set(entries.map((row) => row.id)).size).toBe(2);

  for (const row of entries) {
    expect(row.status).toBe('RECONCILIATION_REQUIRED');
  }

  const notes = await notices(f, recon);

  expect(notes).toHaveLength(2);

 for (const recipientAccountId of both(f)) {
  const expectedContext =
    await expectedRefundNotificationContext(
      f,
      recipientAccountId,
    );

  expect(notes).toContainEqual(
    expect.objectContaining({
      recipientAccountId,
      ...expectedContext,
      dedupKey: buildEventNotificationDedupKey({
        recipientAccountId,
        ...expectedContext,
        eventId: f.eventId,
        kind: recon,
        transitionId: r.id,
      }),
    }),
  );
}

  await notice(f, recon, r.id, refundTarget(r), both(f));

  expect(
    await db.eventRefund.count({
      where: { paymentId: f.paymentId },
    }),
  ).toBe(1);
});
it('rolls back both financial notices and ledger when the transaction aborts', async () => {
  const f = await fixture();
  const r = await approve(f);
  await block(f, r, 'settlement');
  const send = await signed(r);
  const real = financial.notifyEventFinancialTransition;
  jest
    .spyOn(financial, 'notifyEventFinancialTransition')
    .mockImplementationOnce(async (tx, input) => {
      await real(tx, input);
      expect(
        await tx.eventNotification.count({
          where: { eventId: f.eventId, kind: recon },
        }),
      ).toBe(2);
                expect(input.transitionId).toBe(r.id);

      expect(
        await tx.paymentProviderEvent.count({
          where: {
            status: 'RECONCILIATION_REQUIRED',
            paymentAttempt: {
              paymentId: f.paymentId,
            },
          },
        }),
      ).toBe(1);
      throw new Error('rollback after reconciliation');
    });
  await expect(send()).rejects.toThrow('rollback after reconciliation');
  expect(await ledgers(f)).toEqual([]);
  expect(await notices(f, recon)).toEqual([]);
});

async function checkCancellation(f: F, r: EventRefund, cash = false) {
  expect(r.reason).toBe('EVENT_CANCELLED');
  expect(r.amount.toFixed(2)).toBe(
    (await payment(f.paymentId)).amount.toFixed(2),
  );
  expect(
    await db.eventRefund.count({ where: { paymentId: f.paymentId } }),
  ).toBe(1);
  await notice(
    f,
    cash ? 'CASH_REFUND_DUE' : cancelled,
    'event-cancelled:' + r.id,
    refundTarget(r),
    both(f),
  );
  expect(await notices(f, 'ONLINE_REFUND_COMPLETED')).toEqual([]);
  expect(await notices(f, 'CASH_REFUND_COMPLETED')).toEqual([]);
}
it.each([true, false])(
  'new cancellation liability and replay, cash=%s',
  async (cash) => {
    const f = await fixture(cash);
    await cancel(f);
    await cancel(f);
    const r = await read(f.paymentId);
    expect(r.status).toBe('REQUIRED');
    expect((await payment(f.paymentId)).status).toBe('REFUND_REQUIRED');
    expect((await registration(f.id)).status).toBe('CANCELLED');
    await checkCancellation(f, r, cash);
    if (cash) expect(await notices(f, cancelled)).toEqual([]);
  },
);
it.each(['REQUIRED', 'PROCESSING', 'FAILED'] as const)(
  'reclassifies voluntary %s without replacing refund evidence',
  async (status) => {
    const f = await fixture();
    if (status === 'REQUIRED') {
      jest
        .spyOn(app.get(EventOnlineRefundsService), 'initiateOrRetryRefund')
        .mockRejectedValueOnce(new Error('test provider unavailable'));
    }
    const r = await approve(f);
    if (status === 'FAILED') await (await signed(r, 'FAILED'))();
    const before = await read(f.paymentId);
    expect(before).toMatchObject({ status, reason: 'VOLUNTARY' });
    await cancel(f);
    await cancel(f);
    const after = await read(f.paymentId);
    expect(after).toMatchObject({
      id: r.id,
      status,
      currentOperationId: before.currentOperationId,
      providerRefundRef: before.providerRefundRef,
      idempotencyKey: r.idempotencyKey,
      amount: before.amount,
      currency: before.currency,
    });
    await checkCancellation(f, after);
  },
);
it('only voluntary cash collection expires; preserves invitation, seat and capture until cancellation restores the liability', async () => {
  const f = await fixture(true);
  const r = await approve(f);
  const active = () =>
    db.eventInvitation.findMany({
      where: { registrationId: f.id, revokedAt: null },
    });
  const occupied = () =>
    db.eventRegistration.count({
      where: {
        eventId: f.eventId,
        status: 'CONFIRMED',
        participationType: 'ATTENDEE',
      },
    });
  const invitations = await active();
  expect(invitations).toHaveLength(1);
  const seat = await registration(f.id);
  const paid = await payment(f.paymentId);
  await due(f);
  expect(await expire(f)).toBe(1);
  expect(await expire(f)).toBe(0);
  await notice(
    f,
    'WITHDRAWAL_EXPIRED',
    r.withdrawalRequestId!,
    'event-withdrawal:' + r.withdrawalRequestId,
  );
  expect((await read(f.paymentId)).status).toBe('EXPIRED');
  expect(await active()).toEqual(invitations);
  expect(await occupied()).toBe(1);
  expect(await registration(f.id)).toEqual(seat);
  expect(await payment(f.paymentId)).toEqual(paid);
  await cancel(f);
  expect(await read(f.paymentId)).toMatchObject({
    id: r.id,
    reason: 'EVENT_CANCELLED',
    status: 'REQUIRED',
  });
  const cash = await notices(f, 'CASH_REFUND_DUE');
  expect(cash).toHaveLength(4);
  for (const recipientAccountId of both(f)) {
  const expectedContext =
    await expectedRefundNotificationContext(
      f,
      recipientAccountId,
    );

  expect(cash).toContainEqual(
    expect.objectContaining({
      recipientAccountId,
      ...expectedContext,
      dedupKey: buildEventNotificationDedupKey({
        recipientAccountId,
        ...expectedContext,
        eventId: f.eventId,
        kind: 'CASH_REFUND_DUE',
        transitionId: 'event-cancelled:' + r.id,
      }),
    }),
  );
}
  expect(await notices(f, cancelled)).toEqual([]);
});
it.each(['online', 'nonvoluntary'] as const)(
  'ordinary cash expiration excludes %s obligations',
  async (mode) => {
    const f = await fixture(mode === 'nonvoluntary');
    const r = await approve(f);
    if (mode === 'online') await (await signed(r, 'UNKNOWN'))();
    else
      await db.eventRefund.update({
        where: { id: r.id },
        data: { reason: 'ORGANIZER_CONVERSION' },
      });
    const prior = await read(f.paymentId);
    await due(f);
    expect(await expire(f)).toBe(0);
    expect(await read(f.paymentId)).toEqual(prior);
    expect(await notices(f, 'WITHDRAWAL_EXPIRED')).toEqual([]);
  },
);
it('does not reissue a completed online refund at cancellation', async () => {
  const f = await fixture();
  const r = await approve(f);
  await (
    await signed(r)
  )();
  const before = await read(f.paymentId);
  await cancel(f);
  expect(await read(f.paymentId)).toEqual(before);
  await notice(f, 'ONLINE_REFUND_COMPLETED', r.id, refundTarget(r));
  expect(await notices(f, cancelled)).toEqual([]);
});
it('historical capture retains original generation on cancellation', async () => {
  const f = await fixture();
  await db.eventRegistration.update({
    where: { id: f.id },
    data: {
      generation: { increment: 1 },
      status: 'CANCELLED',
      endReason: 'STUDENT_CANCELLED',
      cancelledAt: await clock(),
    },
  });
  await cancel(f);
  const r = await read(f.paymentId);
  expect(r.generation).toBe(f.generation);
  expect((await registration(f.id)).generation).toBe(f.generation + 1);
  await checkCancellation(f, r);
});
it.each(['after', 'concurrent'] as const)(
  'capture %s cancellation preserves one financial liability',
  async (timing) => {
    const f = await fixture(false, true);
    const capture = () => callback(f.attemptId!, 'SUCCEEDED');
    if (timing === 'after') {
      await cancel(f);
      await capture();
    } else await Promise.all([capture(), cancel(f)]);
    const r = await read(f.paymentId);
    expect(r).toMatchObject({ status: 'REQUIRED', reason: 'EVENT_CANCELLED' });
    expect(r.amount.toFixed(2)).toBe(
      (await payment(f.paymentId)).amount.toFixed(2),
    );
    expect((await payment(f.paymentId)).status).toBe('REFUND_REQUIRED');
    expect((await registration(f.id)).status).toBe('CANCELLED');
    expect(
      await db.eventRefund.count({ where: { paymentId: f.paymentId } }),
    ).toBe(1);
    const late =
      (await attemptById(f.attemptId!)).status ===
      'LATE_SUCCESS_REFUND_REQUIRED';
    if (timing === 'after') expect(late).toBe(true);
    await notice(
      f,
      late ? 'PAYMENT_REFUND_REQUIRED' : cancelled,
      late ? r.id : 'event-cancelled:' + r.id,
      refundTarget(r),
      both(f),
    );
    expect(
      await notices(f, late ? cancelled : 'PAYMENT_REFUND_REQUIRED'),
    ).toEqual([]);
    expect(await notices(f, 'ONLINE_REFUND_COMPLETED')).toEqual([]);
  },
);

async function publishRevision(f: F) {
  const resolvedAt = await clock();
  await db.$transaction([
    db.event.update({ where: { id: f.eventId }, data: { revision: 2 } }),
    db.eventRevision.create({
      data: {
        eventId: f.eventId,
        baseRevision: 1,
        proposedRevision: 2,
        round: 1,
        snapshot: {},
        state: 'APPLIED',
        resolvedAt,
        createdById: f.admin,
      },
    }),
  ]);
}
it.each(['cash', 'online'] as const)(
  'exceptional %s approval survives the ordinary cutoff and uses withdrawal-specific identity',
  async (method) => {
    const f = await fixture(method === 'cash');
    await publishRevision(f);
    await due(f);
    const request = () =>
      app
        .get(EventWithdrawalsService)
        .requestMaterialChangeWithdrawal(f.id, f.account, 'Changed venue');
    const { withdrawal: w } = await request();
    await request();
    const r = await read(f.paymentId);
    expect(r).toMatchObject({
      withdrawalRequestId: w.id,
      reason: 'MATERIAL_CHANGE',
      status: 'REQUIRED',
    });
    await notice(f, 'WITHDRAWAL_APPROVED', w.id, 'event-withdrawal:' + w.id);
    if (method === 'cash')
      await notice(
        f,
        'CASH_REFUND_DUE',
        'material-change:' + w.id + ':' + r.id,
        refundTarget(r),
        both(f),
      );
    else expect(await notices(f, 'CASH_REFUND_DUE')).toEqual([]);
    expect(await expire(f)).toBe(0);
    expect(await read(f.paymentId)).toEqual(r);
    expect(await notices(f, 'WITHDRAWAL_EXPIRED')).toEqual([]);
    expect(await registration(f.id)).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });
  },
);
it.each(['cancellation', 'material'] as const)(
  'system recovery starts one %s refund after the primary assignment is revoked',
  async (mode) => {
    const f = await fixture();
    if (mode === 'material') {
      await publishRevision(f);
      await app
        .get(EventWithdrawalsService)
        .requestMaterialChangeWithdrawal(f.id, f.account);
    } else await cancel(f);
    const original = await read(f.paymentId);
    await db.clubAdminAssignment.updateMany({
      where: { accountId: f.admin, revokedAt: null },
      data: { revokedAt: await clock(), revokedById: f.dean },
    });
    const worker = new EventOnlineRefundsService(
      db,
      config,
      app.get(ClubAdminAssignmentsService),
      provider,
    );
    // Limit the worker's poll to this fixture; use the real query and settlement path.
    const query = db.eventRefund.findMany.bind(db.eventRefund);
    const scoped = jest
      .spyOn(db.eventRefund, 'findMany')
      .mockImplementation((args) =>
        query({
          ...args,
          where: { AND: [args?.where ?? {}, { id: original.id }] },
        }),
      );
    try {
      expect(await worker.recoverApprovedRefunds(1)).toBe(1);
      expect(await worker.recoverApprovedRefunds(1)).toBe(0);
    } finally {
      scoped.mockRestore();
    }
    const r = await read(f.paymentId);
    expect(r).toMatchObject({
      status: 'PROCESSING',
      id: original.id,
      amount: original.amount,
    });
    await notice(
      f,
      'ONLINE_REFUND_PROCESSING',
      r.currentOperationId!,
      refundTarget(r),
    );
    await (
      await signed(r, 'FAILED')
    )();
    await notice(
      f,
      'ONLINE_REFUND_FAILED',
      r.currentOperationId!,
      refundTarget(r),
    );
    expect((await read(f.paymentId)).status).toBe('FAILED');
  },
);
it.each([false, true])(
  'organizer conversion preserves the paid generation and a single refund, cash=%s',
  async (cash) => {
    const f = await fixture(cash);
    const { clubId } = await db.event.findUniqueOrThrow({
      where: { id: f.eventId },
    });
    const { universityStudentId: studentId } =
      await db.account.findUniqueOrThrow({ where: { id: f.account } });
    const startDate = time(-1440);
    await db.membership.create({
      data: {
        clubId,
        studentId: studentId!,
        activatedAt: startDate,
        expiresAt: time(300 * 1440),
      },
    });
    await db.boardAppointment.create({
      data: {
        clubId,
        studentId: studentId!,
        position: 'Board member',
        startDate,
        endDate: time(180 * 1440),
      },
    });
    const conversion = new EventOrganizerParticipationService(
      app.get(EventRegistrationLifecycleService),
    );
    const now = await clock();
    await db.$transaction((tx) =>
      conversion.assignOrganizers(tx, f.eventId, now),
    );
    const r = await read(f.paymentId);
    expect(r).toMatchObject({
      reason: 'ORGANIZER_CONVERSION',
      status: 'REQUIRED',
      generation: f.generation,
    });
    expect(r.amount.toFixed(2)).toBe(
      (await payment(f.paymentId)).amount.toFixed(2),
    );
    expect(await registration(f.id)).toMatchObject({
      participationType: 'ORGANIZER',
      status: 'CONFIRMED',
      generation: f.generation + 1,
    });
    await notice(
      f,
      'PAYMENT_REFUND_REQUIRED',
      'organizer-conversion:' + r.id,
      refundTarget(r),
      both(f),
    );
    if (cash)
      await notice(
        f,
        'CASH_REFUND_DUE',
        'organizer-conversion:' + r.id,
        refundTarget(r),
        both(f),
      );
    else expect(await notices(f, 'CASH_REFUND_DUE')).toEqual([]);
  },
);
