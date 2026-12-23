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
import { EventPaymentExpirationService } from '../src/modules/payments/event-payment-expiration.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { createStudents, eventData } from './helpers/notification-fixtures';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';
import {
  PaymentReminderProducer,
} from '../src/shared/notifications/payment-reminder.producer';
jest.setTimeout(60000);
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

async function selectCash(f: Attendee) {
  return (
    await app.get(EventPaymentsService).selectCashPayment(f.account, f.id)
  ).payment;
}
async function runEventPaymentReminders(
  activationWatermark = time(-30 * 1440),
): Promise<void> {
  const producer = new PaymentReminderProducer();

  const [clock] = await db.$queryRaw<
    Array<{ now: Date }>
  >`
    SELECT clock_timestamp() AS "now"
  `;

  await producer.processBatches(db, {
    now: clock.now,
    activationWatermark,
  });
}

async function eventPaymentReminderRows(
  f: Attendee,
) {
  return db.eventNotification.findMany({
    where: {
      recipientAccountId: f.account,
      eventId: f.eventId,
      kind: 'EVENT_PAYMENT_DUE_24_HOURS',
    },
    orderBy: {
      createdAt: 'asc',
    },
  });
}

async function configureEventReminderWindow(
  f: Attendee,
  deadlineMinutes = 12 * 60,
  windowMinutes = 3 * 1440,
) {
  const deadline = time(deadlineMinutes);

  const registeredAt = new Date(
    deadline.getTime() -
      windowMinutes * minute,
  );

  await db.eventRegistration.update({
    where: {
      id: f.id,
    },
    data: {
      registeredAt,
      paymentDeadlineAt: deadline,
    },
  });

  return deadline;
}

async function eventReminderFixture(
  deadlineMinutes = 12 * 60,
  windowMinutes = 3 * 1440,
) {
  const f = await register(
    await eventFixture(),
  );

  await configureEventReminderWindow(
    f,
    deadlineMinutes,
    windowMinutes,
  );

  return f;
}


describe('Automatic event payment reminders', () => {
  it('delivers a reminder within the final 24 hours', async () => {
    const f = await eventReminderFixture();

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([
      expect.objectContaining({
        recipientAccountId: f.account,
        eventId: f.eventId,
        category: 'EVENT',
        kind: 'EVENT_PAYMENT_DUE_24_HOURS',
        targetReference:
          `event-registration:${f.id}`,
      }),
    ]);
  });

  it('does not remind more than 24 hours before payment deadline', async () => {
    const f = await eventReminderFixture(
      36 * 60,
    );

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses a short payment window', async () => {
    const f = await eventReminderFixture(
      6 * 60,
      12 * 60,
    );

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses an exactly 24-hour payment window', async () => {
    const f = await eventReminderFixture(
      12 * 60,
      1440,
    );

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('does not remind after the effective payment deadline', async () => {
    const f = await eventReminderFixture();

    await past(f, 5);

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('does not backfill reminders scheduled before activation', async () => {
    const f = await eventReminderFixture();

    await runEventPaymentReminders(
      time(-60),
    );

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses disabled student accounts', async () => {
    const f = await eventReminderFixture();

    await db.account.update({
      where: {
        id: f.account,
      },
      data: {
        status: 'DISABLED',
      },
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses processing online payments', async () => {
    const f = await eventReminderFixture();

    const attemptId = await online(f);

    expect(
      await attemptById(attemptId),
    ).toMatchObject({
      status: 'PROCESSING',
      payment: {
        status: 'PROCESSING',
      },
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses unresolved provider outcomes', async () => {
    const f = await eventReminderFixture();

    const attemptId = await online(f);

    await callback(
      attemptId,
      'UNKNOWN',
    );

    expect(
      await attemptById(attemptId),
    ).toMatchObject({
      status: 'UNKNOWN',
      payment: {
        status: 'PROCESSING',
      },
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('reminds after a retryable online payment failure', async () => {
    const f = await eventReminderFixture();

    const attemptId = await online(f);

    await callback(
      attemptId,
      'FAILED',
    );

    expect(
      await registration(f.id),
    ).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'FAILED',
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toHaveLength(1);
  });

  it('suppresses a failed payment when a retry is processing', async () => {
    const f = await eventReminderFixture();

    const first = await online(f);

    await callback(first, 'FAILED');

    const second = await online(f);

    expect(
      await attemptById(second),
    ).toMatchObject({
      status: 'PROCESSING',
      payment: {
        status: 'PROCESSING',
      },
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses confirmed online payments', async () => {
    const f = await eventReminderFixture();

    const attemptId = await online(f);

    await callback(
      attemptId,
      'SUCCEEDED',
    );

    expect(
      await registration(f.id),
    ).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('suppresses expired registrations', async () => {
    const f = await eventReminderFixture();

    await past(f, 5);

    await app
      .get(EventPaymentExpirationService)
      .expireRegistration(f.id);

    expect(
      await registration(f.id),
    ).toMatchObject({
      status: 'EXPIRED',
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('does not change registration state when delivering a reminder', async () => {
    const f = await eventReminderFixture();

    const before = await registration(f.id);

    await runEventPaymentReminders();

    const after = await registration(f.id);

    expect(after.status).toBe(
      before.status,
    );

    expect(after.paymentStatus).toBe(
      before.paymentStatus,
    );

    expect(after.generation).toBe(
      before.generation,
    );

    expect(after.paymentDeadlineAt).toEqual(
      before.paymentDeadlineAt,
    );

    expect(
      await eventPaymentReminderRows(f),
    ).toHaveLength(1);
  });
});

describe('Event payment reminder deadline reconciliation', () => {
  it('uses the event registration deadline when it is earlier', async () => {
    const f = await eventReminderFixture(
      36 * 60,
      4 * 1440,
    );

    await db.event.update({
      where: {
        id: f.eventId,
      },
      data: {
        registrationDeadlineAt:
          time(12 * 60),
      },
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toHaveLength(1);
  });

  it('suppresses obsolete reminders after deadline extension', async () => {
    const f = await eventReminderFixture();

    await db.eventRegistration.update({
      where: {
        id: f.id,
      },
      data: {
        paymentDeadlineAt:
          time(36 * 60),
      },
    });

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toEqual([]);
  });

  it('delivers a new occurrence when an extended deadline approaches', async () => {
    const f = await eventReminderFixture();

    await runEventPaymentReminders();

    const first =
      await eventPaymentReminderRows(f);

    expect(first).toHaveLength(1);

    await db.eventRegistration.update({
      where: {
        id: f.id,
      },
      data: {
        paymentDeadlineAt:
          time(18 * 60),
      },
    });

    await runEventPaymentReminders();

    const all =
      await eventPaymentReminderRows(f);

    expect(all).toHaveLength(2);

    expect(
      new Set(
        all.map(row => row.dedupKey),
      ).size,
    ).toBe(2);
  });

  it('does not duplicate reminders after repeated execution', async () => {
    const f = await eventReminderFixture();

    await runEventPaymentReminders();

    await runEventPaymentReminders();

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(f),
    ).toHaveLength(1);
  });

  it('does not recreate a deleted reminder', async () => {
    const f = await eventReminderFixture();

    await runEventPaymentReminders();

    const [notice] =
      await eventPaymentReminderRows(f);

    expect(notice).toBeDefined();

    await app
      .get(NotificationsService)
      .deleteOwnNotification(
        notice.id,
        f.account,
      );

    await runEventPaymentReminders();

    const all =
      await eventPaymentReminderRows(f);

    expect(all).toHaveLength(1);

    expect(all[0].deletedAt)
      .toBeInstanceOf(Date);
  });

  it('deduplicates concurrent reminder execution', async () => {
    const f = await eventReminderFixture();

    await Promise.all([
      runEventPaymentReminders(),
      runEventPaymentReminders(),
      runEventPaymentReminders(),
    ]);

    expect(
      await eventPaymentReminderRows(f),
    ).toHaveLength(1);
  });

  it('preserves separate occurrences across registration generations', async () => {
    const first =
      await eventReminderFixture();

    await runEventPaymentReminders();

    expect(
      await eventPaymentReminderRows(first),
    ).toHaveLength(1);

    await past(first, 5);

    await app
      .get(EventPaymentExpirationService)
      .expireRegistration(first.id);

    await db.event.update({
      where: {
        id: first.eventId,
      },
      data: {
        registrationDeadlineAt:
          time(2 * 1440),
      },
    });

    const second = await register(
      first.eventId,
      first.account,
    );

    expect(second.id).toBe(first.id);

    expect(second.generation).toBe(
      first.generation + 1,
    );

    await configureEventReminderWindow(
      second,
    );

    await runEventPaymentReminders();

    const all =
      await eventPaymentReminderRows(second);

    expect(all).toHaveLength(2);

    expect(
      new Set(
        all.map(row => row.dedupKey),
      ).size,
    ).toBe(2);
  });
});

describe('Event payment reminder cash and cancellation', () => {
  it('reminds while cash is awaiting confirmation', async () => {
    const f = await eventReminderFixture();
    await selectCash(f);
    await runEventPaymentReminders();
    expect(await eventPaymentReminderRows(f)).toHaveLength(1);
  });
  it('suppresses confirmed cash', async () => {
    const f = await eventReminderFixture();
    const admin = await assignPrimaryAdmin(f);
    const payment = await selectCash(f);
    await app.get(EventPaymentsService).confirmCashPayment(admin.id, f.eventId, payment.id, true);
    await runEventPaymentReminders();
    expect(await eventPaymentReminderRows(f)).toHaveLength(0);
  });
  it('suppresses student cancellation', async () => {
    const f = await eventReminderFixture();
    await selectCash(f);
    await app.get(EventWithdrawalsService).cancelRegistration(f.id, f.account);
    await runEventPaymentReminders();
    expect(await eventPaymentReminderRows(f)).toHaveLength(0);
  });
  it('suppresses payment when confirmed attendees fill capacity', async () => {
    const eventId = await eventFixture(1);
    const f = await register(eventId);
    await configureEventReminderWindow(f);
    const winner = await register(eventId);
    await callback(await online(winner), 'SUCCEEDED');
    await runEventPaymentReminders();
    expect(await eventPaymentReminderRows(f)).toHaveLength(0);
  });
});
