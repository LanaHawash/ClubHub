import { EventOrganizerParticipationService } from '../src/modules/events/event-organizer-participation.service';
import { EventRegistrationLifecycleService } from '../src/modules/events/event-registration-lifecycle.service';
import { EventCancellationService } from '../src/modules/events/event-cancellation.service';
import { EventRefundProviderEventsService } from '../src/modules/payments/event-refund-provider-events.service';
import { EventOnlineRefundsService } from '../src/modules/payments/event-online-refunds.service';
import { EventRefundsService } from '../src/modules/payments/event-refunds.service';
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
import {
  persistEventNotification,
  buildEventNotificationDedupKey,
} from '../src/shared/events/event-notification-persistence';
import type { EventNotificationKind } from '../src/shared/events/event-notification-kinds';
import { createStudents, eventData } from './helpers/notification-fixtures';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

import { EventAttendanceService } from '../src/modules/events/event-attendance.service';
import { EventPaymentExpirationService } from '../src/modules/payments/event-payment-expiration.service';
import { EventInvitationsService } from '../src/modules/events/event-invitations.service';
import { EventManagementService } from '../src/modules/events/event-management.service';
import { reconcileRevisionPaymentTerms } from '../src/modules/events/event-revision-payment-reconciliation';
import { notifyPendingCapacityReached } from '../src/shared/events/event-capacity-notifications';
import * as transitions from '../src/shared/events/event-transition-notifications';
import {
  reconcileEventInvitations,
  reconcileRegistrationInvitation,
  revokeRegistrationInvitations,
} from '../src/shared/events/event-invitation-lifecycle';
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
async function register(eventId: string, account?: string, free = false) {
  const recipient = account ?? (await owner());
  const r = await app
    .get(EventRegistrationsService)
    .register(eventId, recipient);
  const current = await registration(r.id);
  expect(current.status).toBe(free ? 'CONFIRMED' : 'PENDING_PAYMENT');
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
async function publishRevision(f: Attendee & { admin: string }) {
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
  context: 'PERSONAL' | 'CLUB_ADMIN' | 'STAFF' = 'PERSONAL',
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
const rows = (f: Attendee) =>
  db.eventNotification.findMany({
    where: { eventId: f.eventId, recipientAccountId: f.account },
  });
const kinds = async (f: Attendee) => (await rows(f)).map((n) => n.kind).sort();
const invitations = (f: Attendee) =>
  db.eventInvitation.findMany({ where: { registrationId: f.id } });
const active = (f: Attendee) =>
  db.eventInvitation.findFirstOrThrow({
    where: { registrationId: f.id, revokedAt: null },
  });
const detail = (f: Attendee) =>
  app.get(EventInvitationsService).getOwnInvitation(f.id, f.account);
const list = (f: Attendee) =>
  app.get(EventInvitationsService).listOwnInvitations(f.account);
const leave = (f: Attendee) =>
  app.get(EventWithdrawalsService).cancelRegistration(f.id, f.account);
const freeData = { isFree: true, memberFee: 0, nonMemberFee: 0 };
async function free(physical = false, certificate = false, capacity = 10) {
  const eventId = await eventFixture(capacity);
  await db.event.update({
    where: { id: eventId },
    data: {
      ...freeData,
      deliveryMode: physical ? 'IN_PERSON' : 'ONLINE',
      issuesCertificate: certificate,
    },
  });
  return register(eventId, undefined, true);
}
async function revoked(f: Attendee, id: string) {
  expect(
    (await db.eventInvitation.findUniqueOrThrow({ where: { id } })).revokedAt,
  ).toBeInstanceOf(Date);
  await eventNote(f, 'INVITATION_REVOKED', id);
}
async function privateNotice(f: Attendee) {
  const content = JSON.stringify(await rows(f));
  for (const i of await invitations(f)) {
    for (const value of [i.opaqueToken, i.shortCode, i.tokenDigest])
      if (value) expect(content.includes(value)).toBe(false);
  }
  expect(/https?:|qrPayload|tokenDigest|opaqueToken/i.test(content)).toBe(
    false,
  );
}
it('E01 issues once on free confirmation, repeated reads and retries, rejects overflow', async () => {
  const f = await free(false, false, 1);
  await register(f.eventId, f.account, true);
  await detail(f);
  await list(f);
  const other = await owner();
  await expect(
    app.get(EventRegistrationsService).register(f.eventId, other),
  ).rejects.toThrow();
  expect(await kinds({ ...f, account: other })).toEqual([]);
  const h = await db.eventRegistrationHistory.findFirstOrThrow({
    where: { registrationId: f.id, kind: 'CONFIRMED' },
  });
  await eventNote(f, 'REGISTRATION_CONFIRMED', h.transitionKey);
  await eventNote(f, 'INVITATION_ISSUED', (await active(f)).id);
  expect(await kinds(f)).toEqual([
    'INVITATION_ISSUED',
    'REGISTRATION_CONFIRMED',
  ]);
});
it.each([true, false])(
  'E02 confirms payment and seat together plus one invitation cash=%s',
  async (cash) => {
    const f = await fixture(cash);
    const kind = cash ? 'CASH_PAYMENT_CONFIRMED' : 'ONLINE_PAYMENT_CONFIRMED';
    expect((await eventNote(f, kind, f.paymentId)).body).toMatch(
      /payment.*registration.*confirmed/i,
    );
    expect((await payment(f.paymentId)).status).toBe('CONFIRMED');
    expect((await registration(f.id)).status).toBe('CONFIRMED');
    await eventNote(f, 'INVITATION_ISSUED', (await active(f)).id);
    expect(await invitations(f)).toHaveLength(1);
    expect(
      (await kinds(f)).filter((k) => /CONFIRMED|INVITATION|CAPACITY/.test(k)),
    ).toEqual([kind, 'INVITATION_ISSUED'].sort());
  },
);
it('E03 pending reads, payment history and retries are silent, unpaid cancellation is not withdrawal', async () => {
  const f = await register(await eventFixture());
  for (let i = 0; i < 2; i++) {
    await register(f.eventId, f.account);
    await app.get(EventPaymentsService).getPaymentHistory(f.account, f.id);
  }
  expect(await kinds(f)).toEqual(['REGISTRATION_PAYMENT_REQUIRED']);
  await expect(detail(f)).rejects.toThrow();
  await leave(f);
  expect(await kinds(f)).toEqual([
    'REGISTRATION_CANCELLED',
    'REGISTRATION_PAYMENT_REQUIRED',
  ]);
  expect(await invitations(f)).toEqual([]);
});
it.each([true, false])(
  'E05 expiration is terminal with one notice, processing=%s',
  async (processing) => {
    const f = await register(await eventFixture());
    const id = processing ? await online(f) : undefined;
    await past(f, 40, id);
    const expire = () =>
      app.get(EventPaymentExpirationService).expireRegistration(f.id);
    expect(await expire()).toBe(true);
    await expire();
    await expect(detail(f)).rejects.toThrow();
    expect(await invitations(f)).toEqual([]);
    expect(
      (await kinds(f)).filter((k) => /EXPIRED|CANCELLED|WITHDRAWAL/.test(k)),
    ).toEqual([
      processing ? 'PAYMENT_PROCESSING_EXPIRED' : 'PAYMENT_DEADLINE_EXPIRED',
    ]);
    if (id) {
      await callback(id, 'SUCCEEDED');
      expect((await read((await attemptById(id)).paymentId)).status).toBe(
        'REQUIRED',
      );
    }
    expect((await registration(f.id)).status).toBe('EXPIRED');
  },
);

const capacity = async (f: Attendee) =>
  (await rows(f)).filter((n) => n.kind === 'PAYMENT_CAPACITY_INVALIDATED');
it('E06 free full, replay, reopen and fill in another generation exclude disabled and nonstudent accounts', async () => {
  const id = await eventFixture(1);
  const pending = await register(id),
    disabled = await register(id),
    other = await register(id);
  await db.account.update({
    where: { id: disabled.account },
    data: { status: 'DISABLED' },
  });
  await db.account.update({
    where: { id: other.account },
    data: { role: 'SUPERVISOR' },
  });
  const before = await registration(pending.id);
  await db.event.update({ where: { id }, data: freeData });
  const winner = await register(id, undefined, true);
  const transition = 'attendee:' + winner.id + ':' + winner.generation;
  const now = await clock();
  await db.$transaction((tx) =>
    notifyPendingCapacityReached(tx, id, transition, now),
  );
  await eventNote(
    pending,
    'PAYMENT_CAPACITY_INVALIDATED',
    'capacity:' + transition,
  );
  expect(await capacity(pending)).toHaveLength(1);
  await leave(winner);
  const next = await register(id, winner.account, true);
  expect(next.generation).toBe(winner.generation + 1);
  await eventNote(
    pending,
    'PAYMENT_CAPACITY_INVALIDATED',
    'capacity:attendee:' + winner.id + ':' + next.generation,
  );
  expect(await capacity(pending)).toHaveLength(2);
  for (const excluded of [winner, disabled, other])
    expect(await capacity(excluded)).toEqual([]);
  expect(await registration(pending.id)).toEqual(before);
  expect(
    await db.payment.count({ where: { eventRegistrationId: pending.id } }),
  ).toBe(0);
});
it('E06 paid winner warns before separate late capture cancellation and refund', async () => {
  const event = await eventFixture(1);
  const winner = await register(event),
    loser = await register(event),
    idle = await register(event);
  const id = await online(loser);
  await callback(await online(winner), 'SUCCEEDED');
  expect(await capacity(winner)).toEqual([]);
  for (const f of [idle, loser]) {
    expect(await capacity(f)).toHaveLength(1);
    expect((await registration(f.id)).status).toBe('PENDING_PAYMENT');
  }
  expect((await attemptById(id)).eventInvalidationReason).toBe(
    'CAPACITY_FILLED',
  );
  await callback(id, 'SUCCEEDED');
  expect((await registration(loser.id)).endReason).toBe('CAPACITY_FILLED');
  expect(
    (await kinds(loser)).filter((k) =>
      /CAPACITY|REFUND|CANCELLED|INVITATION/.test(k),
    ),
  ).toEqual([
    'PAYMENT_CAPACITY_INVALIDATED',
    'PAYMENT_REFUND_REQUIRED',
    'REGISTRATION_CANCELLED',
  ]);
  expect((await read((await attemptById(id)).paymentId)).status).toBe(
    'REQUIRED',
  );
  expect(await invitations(loser)).toEqual([]);
  await leave(idle);
  expect(await capacity(idle)).toHaveLength(1);
});
it('E06 applied capacity revision notifies a pending student once across reconciliation retries', async () => {
  const f = await fixture(true);
  const pending = await register(f.eventId);
  await db.eventApproval.create({
    data: {
      eventId: f.eventId,
      round: 1,
      revision: 1,
      reviewerKey: 'deanship',
      reviewerType: 'DEANSHIP',
      coveredClubIds: [],
      proposalSnapshot: { capacity: 10 },
      status: 'APPROVED',
    },
  });
  await publishRevision(f);
  await db.event.update({ where: { id: f.eventId }, data: { capacity: 1 } });
  const now = await clock();
  for (let i = 0; i < 2; i++)
    await db.$transaction((tx) =>
      reconcileRevisionPaymentTerms(tx, f.eventId, now),
    );
  await eventNote(
    pending,
    'PAYMENT_CAPACITY_INVALIDATED',
    'capacity:revision:2',
  );
  expect(await capacity(pending)).toHaveLength(1);
  expect(await capacity(f)).toEqual([]);
  expect((await registration(pending.id)).status).toBe('PENDING_PAYMENT');
  expect((await payment(f.paymentId)).status).toBe('CONFIRMED');
});
const material = (f: Attendee) =>
  app
    .get(EventWithdrawalsService)
    .requestMaterialChangeWithdrawal(f.id, f.account, 'Changed venue');
it.each([true, false])(
  'E07 free withdrawal, material=%s, releases the seat and revokes once',
  async (exceptional) => {
    const f = await free(false, false, 1);
    const old = await active(f);
    if (exceptional) {
      await publishRevision({ ...f, admin: (await assignPrimaryAdmin(f)).id });
      await material(f);
    } else await leave(f);
    await revoked(f, old.id);
    await expect(detail(f)).rejects.toThrow();
    const history = await db.eventRegistrationHistory.findFirstOrThrow({
      where: { registrationId: f.id, kind: 'CANCELLED' },
    });
    await eventNote(f, 'WITHDRAWAL_COMPLETED', history.transitionKey);
    expect(
      (await kinds(f)).filter((k) => /CANCELLED|COMPLETED|REVOKED/.test(k)),
    ).toEqual(['INVITATION_REVOKED', 'WITHDRAWAL_COMPLETED']);
    expect((await registration(f.id)).status).toBe('CANCELLED');
    await register(f.eventId, undefined, true);
  },
);
async function settle(f: F, cash: boolean) {
  let r = await read(f.paymentId);
  if (cash) {
    const send = () =>
      app.get(EventRefundsService).confirmCashRefund(f.eventId, r.id, f.admin);
    await send();
    expect((await send()).alreadyCompleted).toBe(true);
  } else {
    if (r.status === 'REQUIRED') {
      await app
        .get(EventOnlineRefundsService)
        .initiateOrRetryRefund(f.eventId, r.id, f.admin);
      r = await read(f.paymentId);
    }
    const send = await signed(r);
    await send();
    await send();
  }
  expect((await read(f.paymentId)).status).toBe('COMPLETED');
  const kind = cash ? 'CASH_REFUND_COMPLETED' : 'ONLINE_REFUND_COMPLETED';
  expect((await kinds(f)).filter((k) => /REFUND_COMPLETED/.test(k))).toEqual([
    kind,
  ]);
  return eventNote(f, kind, r.id, 'event-refund:' + r.id);
}
it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])(
  'E07 paid settlement cash=%s material=%s combines withdrawal with refund',
  async (cash, exceptional) => {
    const f = await fixture(cash);
    const old = await active(f);
    if (exceptional) {
      await publishRevision(f);
      await material(f);
    } else await approve(f);
    expect((await active(f)).id).toBe(old.id);
    const n = await settle(f, cash);
    expect(n.title).toMatch(/withdrawal and refund completed/i);
    expect(n.body).toMatch(/withdrawal.*completed.*refund.*completed/i);
    await revoked(f, old.id);
    expect(
      (await kinds(f)).filter((k) =>
        /REGISTRATION_CANCELLED|WITHDRAWAL_COMPLETED|INVITATION_REVOKED/.test(
          k,
        ),
      ),
    ).toEqual(['INVITATION_REVOKED']);
    expect(
      await db.eventRegistrationHistory.count({
        where: {
          registrationId: f.id,
          kind: 'CANCELLED',
          generation: f.generation,
        },
      }),
    ).toBe(1);
    expect(await registration(f.id)).toMatchObject({
      status: 'CANCELLED',
      paymentStatus: 'REFUNDED',
      endReason: exceptional
        ? 'MATERIAL_CHANGE_WITHDRAWAL'
        : 'VOLUNTARY_WITHDRAWAL',
    });
  },
);
it('E07 failed cash settlement rolls back participation, revocation and notification writes', async () => {
  const f = await fixture(true),
    r = await approve(f);
  const before = await kinds(f),
    old = await active(f);
  const real = financial.notifyEventFinancialTransition;
  jest
    .spyOn(financial, 'notifyEventFinancialTransition')
    .mockImplementation(async (tx, input) => {
      await real(tx, input);
      if (input.kind === 'CASH_REFUND_COMPLETED')
        throw Error('settlement fault');
    });
  await expect(
    app.get(EventRefundsService).confirmCashRefund(f.eventId, r.id, f.admin),
  ).rejects.toThrow('settlement fault');
  expect(await active(f)).toEqual(old);
  expect(await kinds(f)).toEqual(before);
  expect(await read(f.paymentId)).toEqual(r);
  expect((await registration(f.id)).status).toBe('CONFIRMED');
});
it.each([true, false])(
  'E07 event cancellation and late capture settlements do not end participation twice, cash=%s',
  async (cash) => {
    const f = await fixture(cash, !cash);
    const other = await register(f.eventId);
    await callback(await online(other), 'SUCCEEDED');
    const old = await active(other);
    await cancel(f);
    await revoked(other, old.id);
    if (!cash) await callback(f.attemptId!, 'SUCCEEDED');
    else await revoked(f, (await invitations(f))[0].id);
    const n = await settle(f, cash);
    expect(n.title + n.body).not.toMatch(/withdrawal/i);
    expect(await kinds(f)).not.toContain('WITHDRAWAL_COMPLETED');
  },
);

async function convert(f: F) {
  const { clubId } = await db.event.findUniqueOrThrow({
    where: { id: f.eventId },
  });
  const { universityStudentId: studentId } = await db.account.findUniqueOrThrow(
    { where: { id: f.account } },
  );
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
}
it.each([true, false])(
  'E10 conversion preserves organizer invitation across historical refund cash=%s',
  async (cash) => {
    const f = await fixture(cash);
    const old = await active(f);
    await convert(f);
    await revoked(f, old.id);
    const current = await active(f);
    expect(current.generation).toBe(f.generation + 1);
    await eventNote(f, 'INVITATION_ISSUED', current.id);
    expect(await kinds(f)).toContain('ORGANIZER_PARTICIPATION_ADDED');
    const n = await settle(f, cash);
    expect(n.title + n.body).not.toMatch(/withdrawal/i);
    expect(await active(f)).toEqual(current);
    expect(await registration(f.id)).toMatchObject({
      participationType: 'ORGANIZER',
      status: 'CONFIRMED',
    });
    const before = await kinds(f);
    await expect(leave(f)).rejects.toThrow();
    expect(await kinds(f)).toEqual(before);
  },
);
it('E11 replayed organizer removal history preserves the legacy notice and revokes the invitation once', async () => {
  const f = await fixture(true);
  await convert(f);
  const current = await active(f),
    now = await clock();
  const kind = 'ORGANIZER_PARTICIPATION_REVOKED';
  await db.$transaction((tx) =>
    persistEventNotification(tx, {
      eventId: f.eventId,
      recipientAccountId: f.account,
      kind,
      transitionId: 'legacy',
      title: 'Historical removal',
      body: 'Historical notice',
      targetReference: 'event-registration:' + f.id,
      occurredAt: now,
    }),
  );
const legacy = await db.eventNotification.findUniqueOrThrow({
  where: {
    dedupKey: buildEventNotificationDedupKey({
      recipientAccountId: f.account,
      eventId: f.eventId,
      kind,
      transitionId: 'legacy',
    }),
  },
});

expect(legacy).toMatchObject({
  recipientAccountId: f.account,
  eventId: f.eventId,
  kind,
  context: null,
  contextClubId: null,
  category: 'EVENT',
  title: 'Historical removal',
  body: 'Historical notice',
  targetReference: 'event-registration:' + f.id,
  deletedAt: null,
});
  // No standalone removal endpoint. Exercise the terminal history producer directly.
  await db.$transaction(async (tx) => {
    const ended = await tx.eventRegistration.update({
      where: { id: f.id },
      data: {
        status: 'CANCELLED',
        endReason: 'ORGANIZER_REVOKED',
        cancelledAt: now,
      },
    });
    for (let i = 0; i < 2; i++)
      await app
        .get(EventRegistrationLifecycleService)
        .appendHistory(tx, {
          registration: ended,
          kind: 'REVOKED',
          revision: 1,
          occurredAt: now,
        });
  });
  await revoked(f, current.id);
  expect((await rows(f)).filter((n) => n.kind === kind)).toEqual([legacy]);
  expect(
    (await kinds(f)).filter((k) => k === 'INVITATION_REVOKED'),
  ).toHaveLength(2);
  await expect(detail(f)).rejects.toThrow();
});
it('E08 concurrent list/detail repair issues once, unauthorized and ineligible reads cannot repair', async () => {
  const f = await free(true);
  await expect(detail(f)).rejects.toThrow();
  await db.event.update({
    where: { id: f.eventId },
    data: { deliveryMode: 'ONLINE' },
  });
  await expect(detail({ ...f, account: await owner() })).rejects.toThrow();
  expect(await invitations(f)).toEqual([]);
  await Promise.all([detail(f), list(f), detail(f)]);
  await list(f);
  await detail(f);
  await eventNote(f, 'INVITATION_ISSUED', (await active(f)).id);
  expect(await invitations(f)).toHaveLength(1);
  expect(await kinds(f)).toEqual([
    'INVITATION_ISSUED',
    'REGISTRATION_CONFIRMED',
  ]);
});
it('E08/E09 revision metadata is silent, replacement and loss of eligibility revoke only active invitations', async () => {
  const f = await free();
  const old = await active(f),
    now = await clock();
  const reconcile = () =>
    db.$transaction((tx) => reconcileEventInvitations(tx, f.eventId, now));
  await db.event.update({ where: { id: f.eventId }, data: { revision: 2 } });
  await reconcile();
  expect(await active(f)).toMatchObject({ id: old.id, revision: 2 });
  expect(await kinds(f)).toEqual([
    'INVITATION_ISSUED',
    'REGISTRATION_CONFIRMED',
  ]);
  await db.event.update({
    where: { id: f.eventId },
    data: { revision: 3, deliveryMode: 'IN_PERSON', issuesCertificate: true },
  });
  await reconcile();
  await revoked(f, old.id);
  const next = await active(f);
  await eventNote(f, 'INVITATION_ISSUED', next.id);
  await db.event.update({
    where: { id: f.eventId },
    data: { revision: 4, issuesCertificate: false },
  });
  await reconcile();
  await reconcile();
  await revoked(f, next.id);
  expect(await invitations(f)).toHaveLength(2);
  expect(
    (await kinds(f)).filter((k) => k === 'INVITATION_REVOKED'),
  ).toHaveLength(2);
  await privateNotice(f);
});
it('E09 a revoked QR and short code cannot authorize attendance after re-registration', async () => {
  const f = await free(true, true);
  const admin = await assignPrimaryAdmin(f);
  const old = await active(f),
    credentials = await detail(f);
  expect(Boolean(credentials.qrPayload && credentials.shortCode)).toBe(true);
  await leave(f);
  await revoked(f, old.id);
  const next = await register(f.eventId, f.account, true);
  const now = await clock();
  await db.$transaction((tx) =>
    revokeRegistrationInvitations(tx, f.id, now, f.generation),
  );
  expect((await active(f)).generation).toBe(next.generation);
  expect(
    (await kinds(f)).filter((k) => k === 'INVITATION_REVOKED'),
  ).toHaveLength(1);
  await privateNotice(f);
  for (const value of [credentials.qrPayload!, credentials.shortCode!])
    expect(JSON.stringify(await rows(f)).includes(value)).toBe(false);
  await db.event.update({
    where: { id: f.eventId },
    data: { startsAt: time(-10), registrationDeadlineAt: time(-20) },
  });
  const attendance = app.get(EventAttendanceService);
  const invalid = { response: { code: 'INVALID_ATTENDANCE_CREDENTIAL' } };
  await expect(
    attendance.recordQrAttendance(f.eventId, admin.id, credentials.qrPayload!),
  ).rejects.toMatchObject(invalid);
  await expect(
    attendance.recordShortCodeAttendance(
      f.eventId,
      admin.id,
      credentials.shortCode!,
    ),
  ).rejects.toMatchObject(invalid);
});
function failNotice(kind: EventNotificationKind) {
  const real = transitions.notifyEventTransition;
  jest
    .spyOn(transitions, 'notifyEventTransition')
    .mockImplementation(async (tx, input) => {
      await real(tx, input);
      if (input.kind === kind) throw Error('notice fault');
    });
}
it.each([true, false])(
  'E08/E09 lifecycle rollback after notification insert issuance=%s',
  async (issue) => {
    const f = await free(issue);
    if (issue)
      await db.event.update({
        where: { id: f.eventId },
        data: { deliveryMode: 'ONLINE' },
      });
    const before = await invitations(f),
      initial = await kinds(f),
      now = await clock();
    failNotice(issue ? 'INVITATION_ISSUED' : 'INVITATION_REVOKED');
    await expect(
      issue
        ? db.$transaction((tx) =>
            reconcileRegistrationInvitation(tx, f.id, now),
          )
        : leave(f),
    ).rejects.toThrow('notice fault');
    expect(await invitations(f)).toEqual(before);
    expect(await kinds(f)).toEqual(initial);
    expect((await registration(f.id)).status).toBe('CONFIRMED');
  },
);

const link = 'https://private.example.com/private-access';
const eventRow = (eventId: string) =>
  db.event.findUniqueOrThrow({ where: { id: eventId } });
async function change(f: Attendee, admin: string, meetingLink: string | null) {
  const e = await eventRow(f.eventId);
  return app
    .get(EventManagementService)
    .updateMeetingLink(f.eventId, admin, {
      expectedRevision: e.revision,
      expectedUpdatedAt: e.updatedAt.toISOString(),
      meetingLink,
    });
}
const links = async (f: Attendee) =>
  (await rows(f)).filter((n) => n.kind.startsWith('MEETING_LINK_'));
it('E13 first availability, unchanged, update, removal and restoration respect audience and privacy', async () => {
  const f = await fixture(true);
  const pending = await register(f.eventId),
    cancelled = await register(f.eventId),
    disabled = await register(f.eventId);
  await leave(cancelled);
  await callback(await online(disabled), 'SUCCEEDED');
  await db.account.update({
    where: { id: disabled.account },
    data: { status: 'DISABLED' },
  });
  await expect(change(f, pending.account, link)).rejects.toThrow();
  expect(await links(f)).toEqual([]);
  await change(f, f.admin, link);
  await change(f, f.admin, link);
  expect((await links(f)).map((n) => n.kind)).toEqual([
    'MEETING_LINK_AVAILABLE',
  ]);
  await change(f, f.admin, link + '2');
  await change(f, f.admin, null);
  expect(
    (await links(f)).some(
      (n) => n.kind === 'MEETING_LINK_UPDATED' && /removed/.test(n.body),
    ),
  ).toBe(true);
  await change(f, f.admin, link);
  const notes = await links(f);
  expect(notes.map((n) => n.kind).sort()).toEqual([
    'MEETING_LINK_AVAILABLE',
    'MEETING_LINK_AVAILABLE',
    'MEETING_LINK_UPDATED',
    'MEETING_LINK_UPDATED',
  ]);
  for (const n of notes) expect(n.targetReference).toBe('event:' + f.eventId);
  for (const excluded of [pending, cancelled, disabled])
    expect(await links(excluded)).toEqual([]);
  await privateNotice(f);
});
it('E13 link predating confirmation is accessible via the issued invitation without replay', async () => {
  const f = await register(await eventFixture()),
    admin = await assignPrimaryAdmin(f);
  await change(f, admin.id, link);
  await callback(await online(f), 'SUCCEEDED');
  expect(await links(f)).toEqual([]);
  expect((await detail(f)).meetingLink === link).toBe(true);
  await eventNote(f, 'INVITATION_ISSUED', (await active(f)).id);
  await privateNotice(f);
});
it('E13 availability reaches retained participants after deadline on a revised frozen event', async () => {
  const f = await fixture(true);
  await publishRevision(f);
  await db.event.update({
    where: { id: f.eventId },
    data: {
      registrationDeadlineAt: time(-15),
      registrationFrozenAt: time(-20),
    },
  });
  await change(f, f.admin, link);
  expect((await links(f)).map((n) => n.kind)).toEqual([
    'MEETING_LINK_AVAILABLE',
  ]);
});
it('E13 explicit registration closure disables invitation access and delivery', async () => {
  const f = await fixture(true);
  await db.event.update({
    where: { id: f.eventId },
    data: { registrationOpen: false },
  });
  await change(f, f.admin, link);
  expect((await registration(f.id)).status).toBe('CONFIRMED');
  await expect(detail(f)).rejects.toThrow();
  expect(await links(f)).toEqual([]);
});
it('E13 failed notification rolls back link and delivery together', async () => {
  const f = await fixture(true);
  failNotice('MEETING_LINK_AVAILABLE');
  await expect(change(f, f.admin, link)).rejects.toThrow('notice fault');
  expect((await eventRow(f.eventId)).meetingLink).toBeNull();
  expect(await links(f)).toEqual([]);
});

it('E08 listing past events must not backfill success notices for historical gaps', async () => {
  const f = await free(true);
  await db.event.update({
    where: { id: f.eventId },
    data: {
      deliveryMode: 'ONLINE',
      publishedAt: time(-10000),
      registrationDeadlineAt: time(-6000),
      startsAt: time(-4000),
      endsAt: time(-2000),
      startDate: time(-4000),
      endDate: time(-2000),
    },
  });
  await db.eventRegistration.update({
    where: { id: f.id },
    data: { registeredAt: time(-8000), confirmedAt: time(-8000) },
  });
  await list(f);
  await list(f);
  expect((await kinds(f)).filter((k) => k === 'INVITATION_ISSUED')).toEqual([]);
});
it('E08 a former student without invitation access must not receive a fresh invitation notice', async () => {
  const f = await free(true);
  await db.account.update({
    where: { id: f.account },
    data: { role: 'SUPERVISOR' },
  });
  await db.event.update({
    where: { id: f.eventId },
    data: { deliveryMode: 'ONLINE' },
  });
  const now = await clock();
  await db.$transaction((tx) => reconcileEventInvitations(tx, f.eventId, now));
  await expect(detail(f)).rejects.toThrow();
  expect((await kinds(f)).filter((k) => k === 'INVITATION_ISSUED')).toEqual([]);
});

it('E07 an online completion notice failure rolls back refund, invitation and participation together', async () => {
  const f = await fixture(),
    r = await approve(f),
    send = await signed(r);
  const before = await kinds(f),
    old = await active(f);
  const real = financial.notifyEventFinancialTransition;
  jest
    .spyOn(financial, 'notifyEventFinancialTransition')
    .mockImplementation(async (tx, input) => {
      await real(tx, input);
      if (input.kind === 'ONLINE_REFUND_COMPLETED')
        throw Error('callback fault');
    });
  await expect(send()).rejects.toThrow('callback fault');
  expect(await read(f.paymentId)).toEqual(r);
  expect(await active(f)).toEqual(old);
  expect(await kinds(f)).toEqual(before);
  expect((await registration(f.id)).status).toBe('CONFIRMED');
});
it('E05/E09 stale invitation revocation survives deadline suppression with no generic expiration', async () => {
  const f = await register(await eventFixture());
  const old = await db.eventInvitation.create({
    data: {
      registrationId: f.id,
      eventId: f.eventId,
      generation: f.generation,
      kind: 'ONLINE',
      revision: 1,
    },
  });
  await past(f, 5);
  const service = app.get(EventPaymentExpirationService);
  await service.expireRegistration(f.id);
  await service.expireRegistration(f.id);
  await revoked(f, old.id);
  expect(await kinds(f)).toEqual([
    'INVITATION_REVOKED',
    'PAYMENT_DEADLINE_EXPIRED',
    'REGISTRATION_PAYMENT_REQUIRED',
  ]);
});
it('E09 event reconciliation cleans up a stale generation and issues current access only once', async () => {
  const f = await free();
  const old = await active(f);
  await db.eventRegistration.update({
    where: { id: f.id },
    data: { generation: { increment: 1 } },
  });
  const now = await clock();
  for (let i = 0; i < 2; i++)
    await db.$transaction((tx) =>
      reconcileEventInvitations(tx, f.eventId, now),
    );
  await revoked(f, old.id);
  const current = await active(f);
  expect(current.generation).toBe(f.generation + 1);
  await eventNote(f, 'INVITATION_ISSUED', current.id);
  expect(await invitations(f)).toHaveLength(2);
  expect((await kinds(f)).filter((k) => k.startsWith('INVITATION'))).toEqual([
    'INVITATION_ISSUED',
    'INVITATION_ISSUED',
    'INVITATION_REVOKED',
  ]);
});
it('E13 excludes a withdrawn participant and rejects non-online events', async () => {
  const f = await free();
  const admin = await assignPrimaryAdmin(f);
  const withdrawn = await register(f.eventId, undefined, true);
  await leave(withdrawn);
  await change(f, admin.id, link);
  expect(await links(withdrawn)).toEqual([]);
  const physical = await free(true, true);
  await expect(
    change(physical, (await assignPrimaryAdmin(physical)).id, link),
  ).rejects.toThrow();
  expect(await links(physical)).toEqual([]);
});
