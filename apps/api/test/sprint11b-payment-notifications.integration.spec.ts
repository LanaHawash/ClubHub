import { EventRegistrationLifecycleService } from '../src/modules/events/event-registration-lifecycle.service';
import { EventPaymentsService } from '../src/modules/payments/event-payments.service';
import { EventWithdrawalsService } from '../src/modules/events/event-withdrawals.service';
import { reconcileRevisionPaymentTerms } from '../src/modules/events/event-revision-payment-reconciliation';
import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { ClubsService } from '../src/modules/clubs/clubs.service';
import { MembershipApplicationsService } from '../src/modules/membership-applications/membership-applications.service';
import { OnlinePaymentsService } from '../src/modules/payments/online-payments.service';
import { PaymentProviderEventsService } from '../src/modules/payments/payment-provider-events.service';
import { SimulatedPaymentProvider } from '../src/modules/payments/providers/simulated-payment.provider';
import { SimulatedPaymentTimeoutService } from '../src/modules/payments/simulated-payment-timeout.service';
import { EventRegistrationsService } from '../src/modules/events/event-registrations.service';
import { EventOnlinePaymentsService } from '../src/modules/payments/event-online-payments.service';
import { EventPaymentExpirationService } from '../src/modules/payments/event-payment-expiration.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { reconcileApplicationById } from '../src/shared/membership/membership-lifecycle';
import * as outcomes from '../src/shared/notifications/payment-notifications';
import { buildNotificationDedupKey } from '../src/shared/notifications/notification-persistence';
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
let timeout: SimulatedPaymentTimeoutService;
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
  // Drive schedulers explicitly so no background worker can consume a due fixture.
  timeout = new SimulatedPaymentTimeoutService(
    db,
    config,
    provider,
    app.get(PaymentProviderEventsService),
  );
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
const application = (id: string) =>
  db.membershipApplication.findUniqueOrThrow({ where: { id } });
const rows = (recipientAccountId: string) =>
  db.eventNotification.findMany({
    where: { recipientAccountId },
    orderBy: { createdAt: 'asc' },
  });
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
async function ageAttempt(id: string, deadline: Date) {
  await db.paymentAttempt.update({
    where: { id },
    data: {
      initiatedAt: new Date(deadline.getTime() - minute),
      nominalDeadlineAt: deadline,
      processingGraceEndsAt: new Date(deadline.getTime() + 30 * minute),
    },
  });
}
async function simulate(
  id: string,
  applicationId?: string,
  registrationId?: string,
) {
  await db.paymentAttempt.update({
    where: { id },
    data: { initiatedAt: time(-3) },
  });
  await timeout.reconcileTimedOutAttempts(applicationId, registrationId);
  await timeout.reconcileTimedOutAttempts(applicationId, registrationId);
  expect(await attemptById(id)).toMatchObject({
    status: 'FAILED',
    failureCode: 'SIMULATED_PAYMENT_TIMEOUT',
    payment: { status: 'FAILED' },
  });
}
async function membership(minutesAgo?: number) {
  const account = await owner();
  const {
    application: { id },
  } = await app
    .get(MembershipApplicationsService)
    .createOrdinaryApplication(account, (await club()).id);
  const initiate = async () =>
    (await app.get(OnlinePaymentsService).initiateOnlinePayment(account, id))
      .attempt.id;
  const attempt = await initiate();
  if (minutesAgo) {
    const deadline = time(-minutesAgo);
    await db.membershipApplication.update({
      where: { id },
      data: {
        submittedAt: new Date(deadline.getTime() - 14 * 1440 * minute),
        paymentDeadlineAt: deadline,
        originalDeadlineAt: deadline,
        processingGraceEndsAt: new Date(deadline.getTime() + 30 * minute),
      },
    });
    await ageAttempt(attempt, deadline);
  }
  return { account, id, attempt, initiate };
}
type Member = Awaited<ReturnType<typeof membership>>;
async function checkPayment(f: Member, kind: string, attempt = f.attempt) {
  const a = await attemptById(attempt);

  const dedupKey = buildNotificationDedupKey({
    recipientAccountId: f.account,
    context: 'PERSONAL',
    category: 'PAYMENT',
    kind,
    transitionId: attempt,
  });

  const note = await db.eventNotification.findUniqueOrThrow({
    where: { dedupKey },
  });

  expect(note).toMatchObject({
    kind,
    recipientAccountId: f.account,
    context: 'PERSONAL',
    contextClubId: null,
    category: 'PAYMENT',
    targetReference: 'payment:' + a.paymentId,
    eventId: null,
    deletedAt: null,
  });

  expect(note.body).not.toMatch(/not charged|no money|no funds|secret|token/i);

  return note;
}
async function memberKinds(f: Member, ...kinds: string[]) {
  expect((await rows(f.account)).map((n) => n.kind).sort()).toEqual(
    ['MEMBERSHIP_APPLICATION_SUBMITTED', ...kinds].sort(),
  );
}
it('retryable failures are distinct per attempt and callback replay cannot resurrect a deletion', async () => {
  const f = await membership();
  await callback(f.attempt, 'FAILED');
  expect((await application(f.id)).status).toBe('PENDING_PAYMENT');
  expect(await attemptById(f.attempt)).toMatchObject({
    status: 'FAILED',
    payment: { status: 'FAILED' },
  });
  const first = await checkPayment(f, 'PAYMENT_FAILED');
  await memberKinds(f, 'PAYMENT_FAILED');
  await app
    .get(NotificationsService)
    .deleteOwnNotification(first.id, f.account);
  await callback(f.attempt, 'FAILED');
  const next = await f.initiate();
  await callback(next, 'FAILED');
  const second = await checkPayment(f, 'PAYMENT_FAILED', next);
  expect(second.dedupKey).not.toBe(first.dedupKey);
  expect(
    (await db.eventNotification.findUniqueOrThrow({ where: { id: first.id } }))
      .deletedAt,
  ).toBeInstanceOf(Date);
  await memberKinds(f, 'PAYMENT_FAILED', 'PAYMENT_FAILED');
});
it('combines terminal provider failure with application expiration', async () => {
  const f = await membership(5);
  await callback(f.attempt, 'FAILED');
  expect(await application(f.id)).toMatchObject({
    status: 'EXPIRED',
    endReason: 'PAYMENT_FAILED',
  });
  expect((await attemptById(f.attempt)).payment.status).toBe('FAILED');
  await memberKinds(f, 'MEMBERSHIP_APPLICATION_EXPIRED');
  expect(await rows(f.account)).toContainEqual(
    expect.objectContaining({
      kind: 'MEMBERSHIP_APPLICATION_EXPIRED',
      category: 'MEMBERSHIP',
      targetReference: 'membership-application:' + f.id,
    }),
  );
});
it('simulated membership timeout permits retry and produces just the timeout', async () => {
  const f = await membership();
  await simulate(f.attempt, f.id);
  expect((await application(f.id)).status).toBe('PENDING_PAYMENT');
  await memberKinds(f, 'PAYMENT_PROCESSING_TIMEOUT');
  await checkPayment(f, 'PAYMENT_PROCESSING_TIMEOUT');
});
it('membership UNKNOWN remains unresolved', async () => {
  const f = await membership();
  await callback(f.attempt, 'UNKNOWN');
  expect(await attemptById(f.attempt)).toMatchObject({
    status: 'UNKNOWN',
    payment: { status: 'PROCESSING' },
  });
  expect((await application(f.id)).status).toBe('PAYMENT_PROCESSING');
  await memberKinds(f);
});
it.each([false, true])(
  'reconciles late capture once, prior persisted expiration=%s',
  async (expired) => {
    const f = await membership(40);
    if (expired) {
      await reconcileApplicationById(db, f.id);
      await memberKinds(f, 'MEMBERSHIP_APPLICATION_EXPIRED');
      const note = (await rows(f.account)).find(
        (n) => n.kind === 'MEMBERSHIP_APPLICATION_EXPIRED',
      )!;
      expect(note.body).toMatch(/unresolved financial outcome/i);
      expect(note.body).not.toMatch(
        /no money|not charged|no funds|nothing was transferred/i,
      );
    }
    await callback(f.attempt, 'SUCCEEDED');
    expect(await attemptById(f.attempt)).toMatchObject({
      status: 'LATE_SUCCESS_REFUND_REQUIRED',
      payment: { status: 'REFUND_REQUIRED' },
    });
    expect((await application(f.id)).status).toBe('EXPIRED');
    expect(
      await db.membership.count({ where: { sourceApplicationId: f.id } }),
    ).toBe(0);
    await memberKinds(
      f,
      ...(expired ? ['MEMBERSHIP_APPLICATION_EXPIRED'] : []),
      'PAYMENT_RECONCILIATION_REQUIRED',
    );
    await checkPayment(f, 'PAYMENT_RECONCILIATION_REQUIRED');
  },
);
it('reconciles a captured older failure without overwriting the newer live attempt', async () => {
  const f = await membership();
  await callback(f.attempt, 'FAILED');
  const next = await f.initiate();
  await callback(f.attempt, 'SUCCEEDED');
  expect((await attemptById(f.attempt)).status).toBe(
    'LATE_SUCCESS_REFUND_REQUIRED',
  );
  expect(await attemptById(next)).toMatchObject({
    status: 'PROCESSING',
    payment: { status: 'PROCESSING' },
  });
  expect((await application(f.id)).status).toBe('PAYMENT_PROCESSING');
  await memberKinds(f, 'PAYMENT_FAILED', 'PAYMENT_RECONCILIATION_REQUIRED');
  await checkPayment(f, 'PAYMENT_RECONCILIATION_REQUIRED');
});
describe('Sprint 11D membership financial history', () => {
  it('retains the older late capture when the newer retry fails and the application expires', async () => {
    const f = await membership();
    await callback(f.attempt, 'FAILED');
    const next = await f.initiate();
    await callback(f.attempt, 'SUCCEEDED');
    await callback(next, 'FAILED');
    expect((await attemptById(f.attempt)).status).toBe('LATE_SUCCESS_REFUND_REQUIRED');
    expect((await attemptById(next)).status).toBe('FAILED');
    const deadline = time(-60);
    await db.membershipApplication.update({
      where: { id: f.id },
      data: {
        submittedAt: new Date(deadline.getTime() - 14 * 1440 * minute),
        originalDeadlineAt: deadline,
        paymentDeadlineAt: deadline,
      },
    });
    await reconcileApplicationById(db, f.id);
    expect((await application(f.id)).status).toBe('EXPIRED');
    const service = app.get(MembershipApplicationsService);
    const before = await attemptById(f.attempt);
    const dashboard = await service.getStudentMemberships(f.account);
    const item = dashboard.applications.find(row => row.id === f.id);
    expect(await attemptById(f.attempt)).toEqual(before);
    expect(item).toBeDefined();
    // The dashboard needs explicit evidence even if the logical payment was reused.
    expect(JSON.stringify(item)).toMatch(/LATE_SUCCESS_REFUND_REQUIRED|REFUND_REQUIRED|REFUNDED/);
  });

  it('preserves the earlier failure in owner details after a successful retry', async () => {
    const f = await membership();
    await callback(f.attempt, 'FAILED');
    const next = await f.initiate();
    await callback(next, 'SUCCEEDED');
    const service = app.get(MembershipApplicationsService);
    const summary = await service.getStudentMemberships(f.account);
    expect(summary.applications.find(row => row.id === f.id)?.payment?.status).toBe('CONFIRMED');
    const details = await service.getApplicationStatus(f.account, f.id);
    expect((await attemptById(f.attempt)).status).toBe('FAILED');
    expect(JSON.stringify(details)).toContain(f.attempt);
  });

  it('isolates application history and retry authority by owner without changing the obligation', async () => {
    const f = await membership();
    await callback(f.attempt, 'FAILED');
    const service = app.get(MembershipApplicationsService);
    const before = await application(f.id);
    const other = await owner();
    expect((await service.getStudentMemberships(other)).applications).toEqual([]);
    await expect(service.getApplicationStatus(other, f.id)).rejects.toThrow();
    const details = await service.getApplicationStatus(f.account, f.id);
    expect(details).toMatchObject({ application: { id: f.id, paymentDeadlineAt: before.paymentDeadlineAt,
      quotedAmount: before.quotedAmount.toFixed(2), kind: before.kind }, canRetry: true });
    expect(await application(f.id)).toEqual(before);
  });
});

it('membership success combines confirmation and activation', async () => {
  const f = await membership();
  await callback(f.attempt, 'SUCCEEDED');
  const m = await db.membership.findUniqueOrThrow({
    where: { sourceApplicationId: f.id },
  });
  expect((await attemptById(f.attempt)).payment.status).toBe('CONFIRMED');
  await memberKinds(f, 'MEMBERSHIP_ACTIVATED');
  expect(await rows(f.account)).toContainEqual(
    expect.objectContaining({
      kind: 'MEMBERSHIP_ACTIVATED',
      targetReference: 'membership:' + m.id,
    }),
  );
});
it('disabled students receive no new financial notice', async () => {
  const f = await membership(40);
  await db.account.update({
    where: { id: f.account },
    data: { status: 'DISABLED' },
  });
  await callback(f.attempt, 'SUCCEEDED');
  expect((await attemptById(f.attempt)).payment.status).toBe('REFUND_REQUIRED');
  await memberKinds(f);
});
it('rolls back the actual written failure notice with its payment', async () => {
  const f = await membership();
  const real = outcomes.notifyPaymentOutcome;
  jest
    .spyOn(outcomes, 'notifyPaymentOutcome')
    .mockImplementationOnce(async (tx, input) => {
      await real(tx, input);
      expect(
        await tx.eventNotification.count({
          where: { recipientAccountId: f.account, kind: 'PAYMENT_FAILED' },
        }),
      ).toBe(1);
      throw new Error('rollback after financial notice');
    });
  await expect(callback(f.attempt, 'FAILED')).rejects.toThrow(
    'rollback after financial notice',
  );
  expect(await attemptById(f.attempt)).toMatchObject({
    status: 'PROCESSING',
    payment: { status: 'PROCESSING' },
  });
  expect((await application(f.id)).status).toBe('PAYMENT_PROCESSING');
  await memberKinds(f);
});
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
async function past(f: Attendee, minutesAgo: number, attempt?: string) {
  const deadline = time(-minutesAgo);
  await db.event.update({
    where: { id: f.eventId },
    data: { registrationDeadlineAt: deadline },
  });
  await db.eventRegistration.update({
    where: { id: f.id },
    data: { paymentDeadlineAt: deadline },
  });
  if (attempt) await ageAttempt(attempt, deadline);
}
async function eventNote(
  f: Attendee,
  kind: EventNotificationKind,
  transitionId: string,
  target = 'event-registration:' + f.id,
  context: 'PERSONAL' | 'CLUB_ADMIN' = 'PERSONAL',
  contextClubId: string | null = null,
) {
  const dedupKey = buildEventNotificationDedupKey({
    recipientAccountId: f.account,
    context,
    contextClubId,
    eventId: f.eventId,
    kind,
    transitionId,
  });

  const note = await db.eventNotification.findUniqueOrThrow({
    where: { dedupKey },
  });

  expect(note).toMatchObject({
    kind,
    eventId: f.eventId,
    recipientAccountId: f.account,
    context,
    contextClubId,
    targetReference: target,
    category: 'EVENT',
    deletedAt: null,
  });

  return note;
}
async function added(
  f: Attendee,
  run: () => Promise<unknown>,
  ...kinds: string[]
) {
  const before = await db.eventNotification.findMany({
    where: { eventId: f.eventId },
    select: { id: true },
  });
  await run();
  const fresh = await db.eventNotification.findMany({
    where: { eventId: f.eventId, id: { notIn: before.map((n) => n.id) } },
  });
  expect(fresh.map((n) => n.recipientAccountId + ':' + n.kind).sort()).toEqual(
    kinds.map((k) => f.account + ':' + k).sort(),
  );
}
async function refund(f: Attendee, id: string) {
  const a = await attemptById(id);
  expect(a).toMatchObject({
    status: 'LATE_SUCCESS_REFUND_REQUIRED',
    payment: { status: 'REFUND_REQUIRED' },
  });
  const row = await db.eventRefund.findUniqueOrThrow({
    where: { paymentId: a.paymentId },
  });
  expect(row.registrationId).toBe(f.id);
  expect(row.generation).toBe(f.generation);
  expect(row.amount.toFixed(2)).toBe(a.payment.amount.toFixed(2));
  await eventNote(
    f,
    'PAYMENT_REFUND_REQUIRED',
    row.id,
    'event-refund:' + row.id,
  );
}
it('event failures deduplicate per attempt and permit a distinct retry', async () => {
  const f = await register(await eventFixture());
  for (let i = 0; i < 2; i++) {
    const id = await online(f);
    await added(f, () => callback(id, 'FAILED'), 'ONLINE_PAYMENT_FAILED');
    await eventNote(f, 'ONLINE_PAYMENT_FAILED', id);
    expect(await attemptById(id)).toMatchObject({
      status: 'FAILED',
      payment: { status: 'FAILED' },
    });
    expect((await registration(f.id)).status).toBe('PENDING_PAYMENT');
  }
  expect(
    (await rows(f.account)).filter((n) => n.kind === 'ONLINE_PAYMENT_FAILED'),
  ).toHaveLength(2);
});
it('does not turn UNKNOWN into a definitive event failure', async () => {
  const f = await register(await eventFixture());
  const id = await online(f);
  await added(f, () => callback(id, 'UNKNOWN'));
  expect(await attemptById(id)).toMatchObject({
    status: 'UNKNOWN',
    payment: { status: 'PROCESSING' },
  });
});
it('signed simulated event timeout emits timeout only', async () => {
  const f = await register(await eventFixture());
  const id = await online(f);
  await added(f, () => simulate(id, undefined, f.id), 'ONLINE_PAYMENT_TIMEOUT');
  await eventNote(f, 'ONLINE_PAYMENT_TIMEOUT', id);
});
it.each([false, true])(
  'event deadline expiry, unresolved attempt=%s',
  async (processing) => {
    const f = await register(await eventFixture());
    const id = processing ? await online(f) : undefined;
    await past(f, 40, id);
    const kind = processing
      ? 'PAYMENT_PROCESSING_EXPIRED'
      : 'PAYMENT_DEADLINE_EXPIRED';
    const expire = app.get(EventPaymentExpirationService);
    await added(
      f,
      async () => {
        expect(await expire.expireRegistration(f.id)).toBe(true);
        expect(await expire.expireRegistration(f.id)).toBe(false);
        expect(await registration(f.id)).toMatchObject({
          status: 'EXPIRED',
          paymentStatus: 'FAILED',
        });
        expect(
          await db.eventRegistrationHistory.count({
            where: {
              registrationId: f.id,
              generation: f.generation,
              kind: 'EXPIRED',
            },
          }),
        ).toBe(1);
        const note = await eventNote(f, kind, f.id + ':' + f.generation);
        if (id) {
          expect(note.body).toMatch(/unresolved/i);
          expect(await attemptById(id)).toMatchObject({
            status: 'EXPIRED',
            payment: { status: 'EXPIRED' },
          });
        }
      },
      kind,
    );
  },
);
it.each(['FAILED', 'SUCCEEDED'] as const)(
  'suppresses redundant event expiration for %s after deadline',
  async (outcome) => {
    const f = await register(await eventFixture());
    const id = await online(f);
    await past(f, outcome === 'FAILED' ? 5 : 40, id);
    await added(
      f,
      async () => {
        await callback(id, outcome);
        expect((await registration(f.id)).status).toBe('EXPIRED');
        if (outcome === 'FAILED') {
          await eventNote(f, 'ONLINE_PAYMENT_FAILED', id);
          expect((await attemptById(id)).payment.status).toBe('FAILED');
        } else await refund(f, id);
      },
      outcome === 'FAILED'
        ? 'ONLINE_PAYMENT_FAILED'
        : 'PAYMENT_REFUND_REQUIRED',
    );
  },
);
it('combines online payment and confirmed attendance once', async () => {
  const f = await register(await eventFixture());
  const id = await online(f);
  await added(f, () => callback(id, 'SUCCEEDED'), 'ONLINE_PAYMENT_CONFIRMED');
  const a = await attemptById(id);
  expect(a.payment.status).toBe('CONFIRMED');
  expect(await registration(f.id)).toMatchObject({
    status: 'CONFIRMED',
    paymentStatus: 'PAID',
  });
  await eventNote(f, 'ONLINE_PAYMENT_CONFIRMED', a.paymentId);
});
it('capacity invalidates the other pending attempt and later capture creates a single refund', async () => {
  const event = await eventFixture(1);
  const winner = await register(event);
  const loser = await register(event);
  const first = await online(winner);
  const second = await online(loser);
  await callback(first, 'SUCCEEDED');
  expect((await registration(winner.id)).status).toBe('CONFIRMED');
  expect((await attemptById(second)).eventInvalidationReason).toBe(
    'CAPACITY_FILLED',
  );
  await eventNote(
    loser,
    'PAYMENT_CAPACITY_INVALIDATED',
    'capacity:attendee:' + winner.id + ':' + winner.generation,
  );
  expect(
    (await rows(winner.account)).filter(
      (n) => n.kind === 'PAYMENT_CAPACITY_INVALIDATED',
    ),
  ).toHaveLength(0);
  await added(
    loser,
    () => callback(second, 'SUCCEEDED'),
    'PAYMENT_REFUND_REQUIRED',
    'REGISTRATION_CANCELLED',
  );
  const history = await db.eventRegistrationHistory.findFirstOrThrow({
    where: { registrationId: loser.id, kind: 'CANCELLED' },
  });
  await eventNote(loser, 'REGISTRATION_CANCELLED', history.transitionKey);
  await refund(loser, second);
  expect(await registration(loser.id)).toMatchObject({
    status: 'CANCELLED',
    endReason: 'CAPACITY_FILLED',
  });
});
it('uses generation-specific identities when registration is reopened', async () => {
  const first = await register(await eventFixture());
  const expire = app.get(EventPaymentExpirationService);
  await past(first, 5);
  await expire.expireRegistration(first.id);
  const one = await eventNote(
    first,
    'PAYMENT_DEADLINE_EXPIRED',
    first.id + ':' + first.generation,
  );
  await db.event.update({
    where: { id: first.eventId },
    data: { registrationDeadlineAt: time(1440) },
  });
  const second = await register(first.eventId, first.account);
  expect(second.id).toBe(first.id);
  expect(second.generation).toBe(first.generation + 1);
  await past(second, 5);
  await expire.expireRegistration(second.id);
  const two = await eventNote(
    second,
    'PAYMENT_DEADLINE_EXPIRED',
    second.id + ':' + second.generation,
  );
  expect(two.dedupKey).not.toBe(one.dedupKey);
  expect(
    (await rows(first.account)).filter(
      (n) => n.kind === 'PAYMENT_DEADLINE_EXPIRED',
    ),
  ).toHaveLength(2);
});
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
  return admin;
}

it('P12 leaves confirmed cash payments alone when the deadline changes', async () => {
  const f = await register(await eventFixture());
  const admin = await assignPrimaryAdmin(f);
  const payment = await selectCash(f);
  await app
    .get(EventPaymentsService)
    .confirmCashPayment(admin.id, f.eventId, payment.id, true);
  await revise(f, time(30));
  expect(await registration(f.id)).toMatchObject({
    status: 'CONFIRMED',
    paymentStatus: 'PAID',
  });
  expect(
    (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
  ).toBe('CONFIRMED');
  expect(await cashNotices(f)).toEqual([]);
});

it('exposes refund obligations only to the attendee and current primary administrators', async () => {
  const f = await register(await eventFixture());
  const admin = await assignPrimaryAdmin(f);
  const id = await online(f);
  await past(f, 40, id);
  await callback(id, 'SUCCEEDED');
  const a = await attemptById(id);
  const obligation = await db.eventRefund.findUniqueOrThrow({
    where: { paymentId: a.paymentId },
  });
  expect(obligation).toMatchObject({
    status: 'REQUIRED',
    reason: 'LATE_CAPTURE',
  });
  const recipients = await db.eventNotification.findMany({
    where: { eventId: f.eventId, kind: 'PAYMENT_REFUND_REQUIRED' },
  });
  expect(recipients.map((n) => n.recipientAccountId).sort()).toEqual(
    [admin.id, f.account].sort(),
  );
 const event = await db.event.findUniqueOrThrow({
  where: { id: f.eventId },
  select: { clubId: true },
});

const api = app.get(NotificationsService);
  for (const account of [f.account, admin.id]) {
    const note = await eventNote(
  { ...f, account },
  'PAYMENT_REFUND_REQUIRED',
  obligation.id,
  'event-refund:' + obligation.id,
  account === admin.id ? 'CLUB_ADMIN' : 'PERSONAL',
  account === admin.id ? event.clubId : null,
);
   const list = await api.listOwnNotifications(account, {
  category: 'EVENT',
  context: note.context ?? undefined,
  contextClubId: note.contextClubId ?? undefined,
});
    expect(list.items).toContainEqual(
      expect.objectContaining({
        id: note.id,
        targetReference: note.targetReference,
      }),
    );
    expect(
      (await api.listOwnNotifications(account, { category: 'PAYMENT' })).items,
    ).toEqual([]);
  }
});
it('a capture after persisted processing expiry creates only the refund notice', async () => {
  const f = await register(await eventFixture());
  const id = await online(f);
  await past(f, 40, id);
  expect(
    await app.get(EventPaymentExpirationService).expireRegistration(f.id),
  ).toBe(true);
  await added(f, () => callback(id, 'SUCCEEDED'), 'PAYMENT_REFUND_REQUIRED');
  await refund(f, id);
  expect((await registration(f.id)).status).toBe('EXPIRED');
});
it('P07 combines student cancellation of pending event cash with the registration notice', async () => {
  const f = await register(await eventFixture());
  const { payment } = await app
    .get(EventPaymentsService)
    .selectCashPayment(f.account, f.id);
  await added(
    f,
    () => app.get(EventWithdrawalsService).cancelRegistration(f.id, f.account),
    'REGISTRATION_CANCELLED',
  );
  expect(
    (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
  ).toBe('EXPIRED');
  expect(await registration(f.id)).toMatchObject({
    status: 'CANCELLED',
    endReason: 'STUDENT_CANCELLED',
  });
  const history = await db.eventRegistrationHistory.findFirstOrThrow({
    where: { registrationId: f.id, kind: 'CANCELLED' },
  });
  await eventNote(f, 'REGISTRATION_CANCELLED', history.transitionKey);
});
it('P12 notifies the pending cash attendee when revision reconciliation shortens a collectible deadline', async () => {
  const f = await register(await eventFixture());
  const { payment } = await app
    .get(EventPaymentsService)
    .selectCashPayment(f.account, f.id);
  const before = await rows(f.account);
  const cutoff = time(30);
  expect(
    (await registration(f.id)).paymentDeadlineAt!.getTime(),
  ).toBeGreaterThan(cutoff.getTime());
  await db.$transaction(async (tx) => {
    await tx.event.update({
      where: { id: f.eventId },
      data: { registrationDeadlineAt: cutoff, revision: { increment: 1 } },
    });
    await reconcileRevisionPaymentTerms(tx, f.eventId, new Date());
  });
  expect((await registration(f.id)).paymentDeadlineAt).toEqual(cutoff);
  expect(
    (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
  ).toBe('AWAITING_CASH');
  const changes = (await rows(f.account)).filter(
    (n) => !before.some((old) => old.id === n.id),
  );
  expect(changes).toHaveLength(1);
  expect(changes[0].targetReference).toBe('event-registration:' + f.id);
  expect(changes[0].body).toMatch(/deadline|cutoff/i);
  expect(changes[0]).toMatchObject({
    kind: 'CASH_PAYMENT_DEADLINE_CHANGED',
    recipientAccountId: f.account,
    eventId: f.eventId,
  });
  const event = await db.event.findUniqueOrThrow({ where: { id: f.eventId } });
  await eventNote(
    f,
    'CASH_PAYMENT_DEADLINE_CHANGED',
    [f.id, f.generation, event.revision, cutoff.toISOString()].join(':'),
  );
  await db.$transaction((tx) =>
    reconcileRevisionPaymentTerms(tx, f.eventId, new Date()),
  );
  expect(await cashNotices(f)).toEqual(changes);
});

const cashKind = 'CASH_PAYMENT_DEADLINE_CHANGED';
async function selectCash(f: Attendee) {
  return (
    await app.get(EventPaymentsService).selectCashPayment(f.account, f.id)
  ).payment;
}
async function revise(f: Attendee, cutoff: Date, abort = false) {
  return db.$transaction(async (tx) => {
    const event = await tx.event.update({
      where: { id: f.eventId },
      data: { registrationDeadlineAt: cutoff, revision: { increment: 1 } },
    });
    await reconcileRevisionPaymentTerms(tx, f.eventId, new Date());
    if (abort) {
      expect(
        await tx.eventNotification.count({
          where: { eventId: f.eventId, kind: cashKind },
        }),
      ).toBe(1);
      throw new Error('abort after cash notice');
    }
    return event.revision;
  });
}
const cashNotices = (f: Attendee) =>
  db.eventNotification.findMany({
    where: { eventId: f.eventId, kind: cashKind },
  });
it('keeps history and revokes the invitation when the registration producer is suppressed', async () => {
  const f = await register(await eventFixture());

  const invitation = await db.eventInvitation.create({
    data: {
      eventId: f.eventId,
      registrationId: f.id,
      generation: f.generation,
      kind: 'ONLINE',
      revision: 1,
    },
  });

  const now = new Date();

  await added(
    f,
    () =>
      db.$transaction(async (tx) => {
        const expired = await tx.eventRegistration.update({
          where: { id: f.id },
          data: {
            status: 'EXPIRED',
            paymentStatus: 'FAILED',
            endReason: 'PAYMENT_DEADLINE_EXPIRED',
          },
        });

        await app.get(EventRegistrationLifecycleService).appendHistory(tx, {
          registration: expired,
          kind: 'EXPIRED',
          revision: 1,
          occurredAt: now,
          reason: 'PAYMENT_DEADLINE_EXPIRED',
          suppressNotification: true,
        });
      }),

    'INVITATION_REVOKED',
  );

  expect(
    await db.eventRegistrationHistory.count({
      where: {
        registrationId: f.id,
        generation: f.generation,
        kind: 'EXPIRED',
      },
    }),
  ).toBe(1);

  expect(
    (
      await db.eventInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      })
    ).revokedAt,
  ).toEqual(now);

  await eventNote(
    f,
    'INVITATION_REVOKED',
    invitation.id,
    'event-registration:' + f.id,
  );
});
it('preserves ordinary non-payment confirmation delivery', async () => {
  const eventId = await eventFixture();
  await db.event.update({
    where: { id: eventId },
    data: { isFree: true, memberFee: 0, nonMemberFee: 0 },
  });
  const account = await owner();
  const r = await app.get(EventRegistrationsService).register(eventId, account);
  expect((await registration(r.id)).status).toBe('CONFIRMED');
  expect(await rows(account)).toEqual([
    expect.objectContaining({
      eventId,
      kind: 'REGISTRATION_CONFIRMED',
      targetReference: 'event-registration:' + r.id,
    }),
  ]);
});
it.each([
  'unchanged',
  'confirmed',
  'cancelled',
  'online',
  'previous generation',
] as const)('P12 excludes %s obligations', async (mode) => {
  const f = await register(await eventFixture());
  if (mode === 'confirmed' || mode === 'online') {
    const attempt = await online(f);
    if (mode === 'confirmed') await callback(attempt, 'SUCCEEDED');
  } else {
    await selectCash(f);
    if (mode === 'cancelled')
      await app
        .get(EventWithdrawalsService)
        .cancelRegistration(f.id, f.account);
    if (mode === 'previous generation')
      await db.eventRegistration.update({
        where: { id: f.id },
        data: { generation: { increment: 1 } },
      });
  }
  const cutoff =
    mode === 'unchanged'
      ? (await registration(f.id)).paymentDeadlineAt!
      : time(30);
  await revise(f, cutoff);
  expect(await cashNotices(f)).toEqual([]);
});
it('P12 rolls back the new deadline and notification together', async () => {
  const f = await register(await eventFixture());
  await selectCash(f);
  const original = await registration(f.id);
  await expect(revise(f, time(20), true)).rejects.toThrow(
    'abort after cash notice',
  );
  expect((await registration(f.id)).paymentDeadlineAt).toEqual(
    original.paymentDeadlineAt,
  );
  expect(await cashNotices(f)).toEqual([]);
});
it('P12 skips an elapsed deadline, leaving authoritative registration expiration to the lifecycle', async () => {
  const f = await register(await eventFixture());
  const payment = await selectCash(f);
  await revise(f, time(-1));
  expect(await cashNotices(f)).toEqual([]);
  expect(
    (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
  ).toBe('EXPIRED');
  expect(
    await app.get(EventPaymentExpirationService).expireRegistration(f.id),
  ).toBe(true);
  expect((await registration(f.id)).status).toBe('EXPIRED');
  await eventNote(f, 'PAYMENT_DEADLINE_EXPIRED', f.id + ':' + f.generation);
  expect(await cashNotices(f)).toEqual([]);
});
