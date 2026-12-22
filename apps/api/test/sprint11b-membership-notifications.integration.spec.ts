import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { ClubsService } from '../src/modules/clubs/clubs.service';
import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';
import { MembershipApplicationsService } from '../src/modules/membership-applications/membership-applications.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { OnlinePaymentsService } from '../src/modules/payments/online-payments.service';
import { PaymentProviderEventsService } from '../src/modules/payments/payment-provider-events.service';
import { SimulatedPaymentProvider } from '../src/modules/payments/providers/simulated-payment.provider';
import {
  reconcileApplicationById,
  reconcileOrdinaryApplication,
  extendWindowApplicationDeadlines,
} from '../src/shared/membership/membership-lifecycle';
import * as producers from '../src/shared/notifications/membership-notifications';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

jest.setTimeout(30000);
const minute = 60000;
const day = 1440 * minute;
const offset = (ms: number, base = new Date()) => new Date(base.getTime() + ms);
let app: INestApplication<App>;
let db: PrismaService;
let clubs: ClubsService;
let applications: MembershipApplicationsService;
let payments: PaymentsService;
const provider = new SimulatedPaymentProvider(
  new ConfigService({
    SIMULATED_PAYMENT_WEBHOOK_SECRET: randomUUID(),
  }),
);

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SimulatedPaymentProvider)
    .useValue(provider)
    .compile();
  app = trackTestDatabaseResource(module.createNestApplication(), (instance) =>
    instance.close(),
  );
  db = app.get(PrismaService);
  await assertConnectedTestDatabase(db);
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();
  clubs = app.get(ClubsService);
  applications = app.get(MembershipApplicationsService);
  payments = app.get(PaymentsService);
});
afterEach(() => {
  jest.restoreAllMocks();
});
afterAll(async () => {
  if (app) await closeTestDatabaseResource(app);
});

async function student() {
  const key = randomUUID();
  const faculty = await db.faculty.create({ data: { name: key } });
  const major = await db.major.create({
    data: { name: key, facultyId: faculty.id },
  });
  const person = await db.universityStudent.create({
    data: {
      universityId: key.replaceAll('-', '').slice(0, 20),
      email: key + '@example.com',
      fullName: 'Notice Student',
      majorId: major.id,
    },
  });
  const account = await db.account.create({
    data: {
      email: person.email,
      role: 'STUDENT',
      passwordHash: 'fixture-only',
      universityStudentId: person.id,
      status: 'ACTIVE',
    },
  });
  return { accountId: account.id, studentId: person.id };
}

async function club(windowed = false) {
  const key = randomUUID();
  const { id } = await clubs.create({
    name: 'Chess ' + key,
    description: 'Notification test club',
    contactEmail: key + '@example.com',
    classification: 'GENERAL',
    labelIds: [],
    newLabels: [],
    boardMembers: [],
    administrators: [],
    membership: {
      firstTimeFee: '30.00',
      renewalFee: '20.00',
      currency: 'ILS',
      registrationMode: windowed ? 'WINDOWED' : 'ALWAYS_OPEN',
      ...(windowed
        ? {
            opensAt: '2099-01-01T00:00:00.000Z',
            closesAt: '2099-02-01T00:00:00.000Z',
          }
        : {}),
    },
  });
  if (windowed) {
    const window = await db.clubRegistrationWindow.findFirstOrThrow({
      where: { clubId: id },
    });
    await db.clubRegistrationWindow.update({
      where: { id: window.id },
      data: { opensAt: offset(-minute), closesAt: offset(60 * minute) },
    });
  }
  return id;
}

function period(clubId: string, studentId: string, start = -1, end = 364) {
  return db.membership.create({
    data: {
      clubId,
      studentId,
      activatedAt: offset(start * day),
      expiresAt: offset(end * day),
    },
  });
}

async function admin(clubId: string) {
  const owner = await student();
  const actor = await db.account.create({
    data: {
      email: randomUUID() + '@example.com',
      passwordHash: 'fixture',
      role: 'DEANSHIP',
      status: 'ACTIVE',
    },
  });
  const coverage = await period(clubId, owner.studentId);
  const board = await db.boardAppointment.create({
    data: {
      clubId,
      studentId: owner.studentId,
      position: 'President',
      startDate: coverage.activatedAt,
      endDate: offset(180 * day),
    },
  });
  await app.get(ClubAdminAssignmentsService).assignAdmin(
    clubId,
    {
      boardAppointmentId: board.id,
      position: 'PRESIDENT',
    },
    actor.id,
  );
  return owner.accountId;
}

const stored = (id: string) =>
  db.membershipApplication.findUniqueOrThrow({ where: { id } });
const notices = (recipientAccountId: string) =>
  db.eventNotification.findMany({
    where: { recipientAccountId },
    orderBy: { createdAt: 'asc' },
  });

async function apply(windowed = false, renewal = false) {
  const clubId = await club(windowed);
  const owner = await student();
  if (renewal) await period(clubId, owner.studentId, -370, -5);
  const { application } = await applications.createOrdinaryApplication(
    owner.accountId,
    clubId,
  );
  return {
    ...owner,
    clubId,
    id: application.id,
    original: await stored(application.id),
  };
}
type Fixture = Awaited<ReturnType<typeof apply>>;

async function cash(f: Fixture) {
  const { payment } = await payments.selectCashPayment(f.accountId, f.id);
  const actor = await admin(f.clubId);
  return {
    payment,
    confirm: () => payments.confirmCashPayment(actor, f.clubId, payment.id),
  };
}

async function online(f: Fixture) {
  const result = await app
    .get(OnlinePaymentsService)
    .initiateOnlinePayment(f.accountId, f.id);
  const attempt = await db.paymentAttempt.findUniqueOrThrow({
    where: { id: result.attempt.id },
    include: { payment: true },
  });
  return {
    attempt,
    callback: (outcome: 'SUCCEEDED' | 'FAILED', occurredAt = new Date()) => {
      const event = provider.createSignedEvent({
        providerAttemptRef: attempt.providerAttemptRef!,
        outcome,
        occurredAt,
        amount: attempt.payment.amount.toFixed(2),
        currency: attempt.payment.currency,
      });
      return () =>
        app.get(PaymentProviderEventsService).processSignedEvent(event);
    },
  };
}

async function one(
  f: Fixture,
  kind: string,
  target = 'membership-application:' + f.id,
) {
  const rows = await db.eventNotification.findMany({
    where: { targetReference: target, kind },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    category: 'MEMBERSHIP',
    recipientAccountId: f.accountId,
    eventId: null,
    deletedAt: null,
  });
  expect(rows[0].title + rows[0].body).not.toMatch(
    /secret|token|signature|providerAttemptRef|password|\b\d{13,19}\b/i,
  );
  return rows[0];
}

async function activated(f: Fixture, renewal: boolean, expectedCount = 2) {
  const member = await db.membership.findUniqueOrThrow({
    where: { sourceApplicationId: f.id },
  });
  const paid = await stored(f.id);
  expect(paid.status).toBe('PAID');
  expect(member.confirmedPaymentAt).toEqual(paid.paidAt);
  expect(member.activatedAt).toEqual(paid.paidAt);
  const anniversary = new Date(member.activatedAt);
  const month = anniversary.getUTCMonth();
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
  if (month !== anniversary.getUTCMonth()) anniversary.setUTCDate(0);
  expect(member.expiresAt).toEqual(anniversary);
  const note = await one(
    f,
    renewal ? 'MEMBERSHIP_RENEWED' : 'MEMBERSHIP_ACTIVATED',
    'membership:' + member.id,
  );
  expect(note.createdAt).toEqual(member.confirmedPaymentAt);
  expect(note.body).toMatch(/payment.*confirmed/i);
  expect(note.body).toMatch(renewal ? /renewed/i : /active/i);
  expect(await notices(f.accountId)).toHaveLength(expectedCount);
}

it.each([false, true])(
  'M01 and M03/M04 + P01 cash, renewal=%s',
  async (renewal) => {
    const f = await apply(false, renewal);
    expect(f.original.feeType).toBe(renewal ? 'RENEWAL' : 'FIRST_TIME');
    const note = await one(f, 'MEMBERSHIP_APPLICATION_SUBMITTED');
    expect(note.createdAt).toEqual(f.original.submittedAt);
    expect(note.body).toMatch(
      renewal ? /renewal application/i : /membership application/i,
    );
    expect(note.title + note.body).not.toMatch(
      /confirmed|activated|now active/i,
    );
    await expect(
      applications.createOrdinaryApplication(f.accountId, f.clubId),
    ).rejects.toThrow(/pending/i);
    expect(await notices(f.accountId)).toHaveLength(1);
    const { confirm } = await cash(f);
    await confirm();
    await confirm();
    await activated(f, renewal);
  },
);

it('rejects an already covered applicant without a notice', async () => {
  const owner = await student();
  const id = await club();
  await period(id, owner.studentId);
  await expect(
    applications.createOrdinaryApplication(owner.accountId, id),
  ).rejects.toThrow();
  expect(await notices(owner.accountId)).toEqual([]);
});

it.each([false, true])(
  'combines signed online confirmation and activation once, renewal=%s',
  async (renewal) => {
    const f = await apply(false, renewal);
    const send = (await online(f)).callback('SUCCEEDED');
    await send();
    await send();
    await activated(f, renewal);
  },
);

it('a retryable decline does not activate membership', async () => {
  const f = await apply();
  const { attempt, callback } = await online(f);
  const [clock] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  const send = callback('FAILED', clock.now);
  await send();
  await send();
  expect(await stored(f.id)).toMatchObject({
    status: 'PENDING_PAYMENT',
    endReason: null,
    processingGraceEndsAt: null,
  });
  const failed = await db.paymentAttempt.findUniqueOrThrow({
    where: { id: attempt.id },
    include: { payment: true },
  });
  expect(failed).toMatchObject({ status: 'FAILED', payment: { status: 'FAILED' } });
  const delivered = await notices(f.accountId);
  expect(delivered.map(n => n.kind).sort()).toEqual([
    'MEMBERSHIP_APPLICATION_SUBMITTED',
    'PAYMENT_FAILED',
  ]);
  expect(delivered).toContainEqual(expect.objectContaining({
    kind: 'PAYMENT_FAILED',
    category: 'PAYMENT',
    targetReference: 'payment:' + failed.paymentId,
  }));
  expect(
    await db.membership.count({ where: { sourceApplicationId: f.id } }),
  ).toBe(0);
});

it('rolls back cash, membership and the written activation notice together', async () => {
  const f = await apply();
  const { confirm, payment } = await cash(f);
  const real = producers.notifyPaidMembershipActivated;
  jest
    .spyOn(producers, 'notifyPaidMembershipActivated')
    .mockImplementationOnce(async (...args) => {
      await real(...args);
      expect(
        await args[0].eventNotification.count({
          where: { recipientAccountId: f.accountId },
        }),
      ).toBe(2);
      throw new Error('abort after activation');
    });
  await expect(confirm()).rejects.toThrow('abort after activation');
  expect((await stored(f.id)).status).toBe('PENDING_PAYMENT');
  expect(
    (await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status,
  ).toBe('AWAITING_CASH');
  expect(
    await db.membership.count({ where: { sourceApplicationId: f.id } }),
  ).toBe(0);
  expect(await notices(f.accountId)).toHaveLength(1);
});

async function ended(
  f: Fixture,
  status: 'CANCELED' | 'EXPIRED',
  reason: string,
  wording: RegExp,
) {
  await reconcileApplicationById(db, f.id);
  await reconcileApplicationById(db, f.id);
  expect(await stored(f.id)).toMatchObject({ status, endReason: reason });
  const note = await one(f, 'MEMBERSHIP_APPLICATION_' + status);
  expect(note.body).toMatch(wording);
  expect(note.body).not.toMatch(
    /not charged|no (money|funds|payment)|not captured/i,
  );
  expect(await notices(f.accountId)).toHaveLength(2);
}

it.each(['timeout', 'window', 'early', 'withdraw', 'policy'] as const)(
  'M11-M13/P06-P07: %s pending cash',
  async (mode) => {
    const f = await apply(mode === 'window' || mode === 'early');
    const { payment, confirm } = await cash(f);
    if (mode === 'withdraw') {
      await applications.cancelCashApplication(f.accountId, f.id);
      await ended(f, 'CANCELED', 'WITHDRAWN', /withdrawal/i);
    } else if (mode === 'policy') {
      const settings = await db.clubMembershipSettings.findUniqueOrThrow({
        where: { clubId: f.clubId },
      });
      await clubs.updateMembershipMode(f.clubId, {
        registrationMode: 'WINDOWED',
        configVersion: settings.configVersion,
      });
      await ended(f, 'CANCELED', 'POLICY_SWITCH', /policy/i);
    } else if (mode === 'early') {
      await clubs.closeRegistrationWindow(
        f.clubId,
        f.original.registrationWindowId!,
      );
      await ended(f, 'EXPIRED', 'EARLY_WINDOW_CLOSE', /early/i);
    } else {
      const at = f.original.paymentDeadlineAt;
      await db.$transaction((tx) =>
        reconcileOrdinaryApplication(tx, f.original, at),
      );
      expect(
        (await db.payment.findUniqueOrThrow({ where: { id: payment.id } }))
          .status,
      ).toBe('EXPIRED');
      await ended(
        f,
        'EXPIRED',
        mode === 'window' ? 'WINDOW_CLOSED' : 'TIMEOUT',
        mode === 'window' ? /window/i : /payment period/i,
      );
    }
    await expect(confirm()).rejects.toThrow();
    expect(await notices(f.accountId)).toHaveLength(2);
  },
);

it('preserves online grace until its exclusive boundary then expires exactly once', async () => {
  const f = await apply();
  const { attempt } = await online(f);
  const current = await stored(f.id);
  const cutoff = current.processingGraceEndsAt!;
  await db.$transaction((tx) =>
    reconcileOrdinaryApplication(tx, current, offset(-1, cutoff)),
  );
  expect((await stored(f.id)).status).toBe('PAYMENT_PROCESSING');
  expect(await notices(f.accountId)).toHaveLength(1);
  await db.$transaction((tx) =>
    reconcileOrdinaryApplication(tx, current, cutoff),
  );
  await ended(f, 'EXPIRED', 'TIMEOUT', /payment history/i);
  expect(
    (await db.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } }))
      .status,
  ).toBe('EXPIRED');
});

async function overdue(minutes: number) {
  const f = await apply();
  const { attempt, callback } = await online(f);
  const deadline = offset(-minutes * minute);
  const grace = offset(30 * minute, deadline);
  await db.$transaction([
    db.membershipApplication.update({
      where: { id: f.id },
      data: {
        submittedAt: offset(-14 * day, deadline),
        originalDeadlineAt: deadline,
        paymentDeadlineAt: deadline,
        processingGraceEndsAt: grace,
      },
    }),
    db.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        initiatedAt: offset(-5 * minute, deadline),
        nominalDeadlineAt: deadline,
        processingGraceEndsAt: grace,
      },
    }),
  ]);
  return { f, callback, grace };
}

it('reconciles verified in-grace success received after persisted expiry', async () => {
  const { f, callback, grace } = await overdue(40);
  await ended(f, 'EXPIRED', 'TIMEOUT', /payment history/i);
  const send = callback('SUCCEEDED', offset(-minute, grace));
  await send();
  await send();
  await activated(f, false, 3);
});

it.each(['FAILED', 'SUCCEEDED'] as const)(
  'announces terminal provider-driven expiration once: %s',
  async (outcome) => {
    const { f, callback } = await overdue(outcome === 'FAILED' ? 5 : 40);
    const [clock] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const send = callback(outcome, clock.now);
    await send();
    await send();
    expect(
      await db.membership.count({ where: { sourceApplicationId: f.id } }),
    ).toBe(0);
    const payment = await db.payment.findFirstOrThrow({
      where: { membershipApplicationId: f.id },
    });
    expect(payment.status).toBe(
      outcome === 'FAILED' ? 'FAILED' : 'REFUND_REQUIRED',
    );
    if (outcome === 'FAILED') {
      await ended(f, 'EXPIRED', 'PAYMENT_FAILED', /expired/i);
      return;
    }
    await reconcileApplicationById(db, f.id);
    await reconcileApplicationById(db, f.id);
    expect(await stored(f.id)).toMatchObject({
      status: 'EXPIRED',
      endReason: 'PAYMENT_FAILED',
    });
    const delivered = await notices(f.accountId);
    expect(delivered.map(n => n.kind).sort()).toEqual([
      'MEMBERSHIP_APPLICATION_SUBMITTED',
      'PAYMENT_RECONCILIATION_REQUIRED',
    ]);
    const financial = delivered.find(n => n.kind === 'PAYMENT_RECONCILIATION_REQUIRED')!;
    expect(financial).toMatchObject({
      category: 'PAYMENT',
      targetReference: 'payment:' + payment.id,
      deletedAt: null,
    });
    expect(financial.body).not.toMatch(/not charged|no (money|funds|payment)|not captured/i);
  },
);

it.each([false, true])(
  'M14/P12 extends twice without mutating frozen terms, processing=%s',
  async (processing) => {
    const f = await apply(true);
    const attempt = processing ? (await online(f)).attempt : null;
    const windowId = f.original.registrationWindowId!;
    for (const days of [1, 2]) {
      const deadline = offset(days * day, f.original.paymentDeadlineAt);
      await clubs.extendRegistrationWindow(
        f.clubId,
        windowId,
        deadline.toISOString(),
      );
      const current = await stored(f.id);
      expect(current.paymentDeadlineAt).toEqual(deadline);
      expect(current.originalDeadlineAt).toEqual(f.original.originalDeadlineAt);
      expect(current.quotedAmount.toFixed(2)).toBe('30.00');
      expect(current.feeVersionId).toBe(f.original.feeVersionId);
      if (attempt) {
        const grace = offset(30 * minute, deadline);
        expect(current.processingGraceEndsAt).toEqual(grace);
        expect(
          await db.paymentAttempt.findUniqueOrThrow({
            where: { id: attempt.id },
          }),
        ).toMatchObject({
          nominalDeadlineAt: deadline,
          processingGraceEndsAt: grace,
        });
      }
      const notes = (await notices(f.accountId)).filter(
        (n) => n.kind === 'MEMBERSHIP_DEADLINE_CHANGED',
      );
      expect(notes).toHaveLength(days);
      for (const n of notes) {
        expect(n.category).toBe('MEMBERSHIP');
        expect(n.targetReference).toBe('membership-application:' + f.id);
        expect(n.title).toMatch(/extended/i);
      }
      expect(new Set(notes.map((n) => n.dedupKey)).size).toBe(days);
      const note = notes[days - 1];
      await db.$transaction(async (tx) => {
        expect(
          await extendWindowApplicationDeadlines(
            tx,
            f.clubId,
            windowId,
            deadline,
            new Date(),
          ),
        ).toBe(0);
        await producers.notifyMembershipDeadlineChanged(
          tx,
          current,
          offset(-day, deadline),
          deadline,
          note.createdAt,
        );
      });
      expect(await notices(f.accountId)).toHaveLength(days + 1);
    }
  },
);

it.each(['EXPIRED', 'CANCELED'] as const)(
  'does not extend a terminal %s application',
  async (status) => {
    const f = await apply(true);
    if (status === 'EXPIRED') {
      await db.$transaction((tx) =>
        reconcileOrdinaryApplication(
          tx,
          f.original,
          f.original.paymentDeadlineAt,
        ),
      );
    } else {
      await payments.selectCashPayment(f.accountId, f.id);
      await applications.cancelCashApplication(f.accountId, f.id);
    }
    await clubs.extendRegistrationWindow(
      f.clubId,
      f.original.registrationWindowId!,
      offset(day, f.original.paymentDeadlineAt).toISOString(),
    );
    expect(await stored(f.id)).toMatchObject({
      status,
      paymentDeadlineAt: f.original.paymentDeadlineAt,
    });
    expect((await notices(f.accountId)).map((n) => n.kind)).toEqual([
      'MEMBERSHIP_APPLICATION_SUBMITTED',
      'MEMBERSHIP_APPLICATION_' + status,
    ]);
  },
);

it('shortens live processing grace on early close and retains attempt chronology', async () => {
  const f = await apply(true);
  const { attempt } = await online(f);
  const id = f.original.registrationWindowId!;
  await clubs.closeRegistrationWindow(f.clubId, id);
  const window = await db.clubRegistrationWindow.findUniqueOrThrow({
    where: { id },
  });
  const current = await stored(f.id);
  expect(current.status).toBe('PAYMENT_PROCESSING');
  expect(current.processingGraceEndsAt).toEqual(
    offset(30 * minute, window.closedAt!),
  );
  expect(current.processingGraceEndsAt!.getTime()).toBeLessThan(
    attempt.processingGraceEndsAt!.getTime(),
  );
  expect(
    (await db.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } }))
      .nominalDeadlineAt,
  ).toEqual(attempt.nominalDeadlineAt);
  const note = await one(f, 'MEMBERSHIP_DEADLINE_CHANGED');
  expect(note.title).toMatch(/shortened/i);
  expect(note.body).toMatch(/processing/i);
  expect(note.createdAt).toEqual(window.closedAt);
});

it('M15 archives current coverage only and separately cancels a live application', async () => {
  const f = await apply();
  const current = await student();
  const excluded = await Promise.all([
    student(),
    student(),
    student(),
    student(),
  ]);
  const member = await period(f.clubId, current.studentId);
  await period(f.clubId, excluded[0].studentId, -370, -5);
  await period(f.clubId, excluded[1].studentId, 1, 366);
  await period(f.clubId, excluded[2].studentId);
  await db.account.update({
    where: { id: excluded[2].accountId },
    data: { status: 'DISABLED' },
  });
  await period(await club(), excluded[3].studentId);
  const intervals = () =>
    db.membership.findMany({
      where: { clubId: f.clubId },
      orderBy: { id: 'asc' },
    });
  const before = await intervals();
  await clubs.archive(f.clubId);
  await expect(clubs.archive(f.clubId)).rejects.toThrow(/already archived/i);
  await ended(f, 'CANCELED', 'CLUB_ARCHIVED', /archived/i);
  expect(await intervals()).toEqual(before);
  expect(await notices(current.accountId)).toEqual([
    expect.objectContaining({
      kind: 'MEMBERSHIP_CLUB_ARCHIVED',
      category: 'MEMBERSHIP',
      targetReference: 'membership:' + member.id,
    }),
  ]);
  for (const owner of excluded)
    expect(await notices(owner.accountId)).toEqual([]);
});

it('rolls back archive, cancellation and both notices on a failure after persistence', async () => {
  const f = await apply();
  const current = await student();
  await period(f.clubId, current.studentId);
  const real = producers.notifyMembersOfClubArchive;
  jest
    .spyOn(producers, 'notifyMembersOfClubArchive')
    .mockImplementationOnce(async (...args) => {
      await real(...args);
      expect(
        await args[0].eventNotification.count({
          where: {
            recipientAccountId: { in: [current.accountId, f.accountId] },
          },
        }),
      ).toBe(3);
      throw new Error('abort after archive');
    });
  await expect(clubs.archive(f.clubId)).rejects.toThrow('abort after archive');
  expect(
    (await db.club.findUniqueOrThrow({ where: { id: f.clubId } })).status,
  ).toBe('ACTIVE');
  expect((await stored(f.id)).status).toBe('PENDING_PAYMENT');
  expect(await notices(current.accountId)).toEqual([]);
  expect(await notices(f.accountId)).toHaveLength(1);
});

it('serves real notices only to their owner, excludes legacy events and preserves soft deletion on replay', async () => {
  const f = await apply();
  const other = await student();
  const note = await one(f, 'MEMBERSHIP_APPLICATION_SUBMITTED');
  const auth = (sub: string) =>
    'Bearer ' +
    new JwtService().sign(
      { sub, role: 'STUDENT', purpose: 'access' },
      {
        secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: 3600,
      },
    );
  const list = async (
    owner: string,
    path = '/notifications/me?category=MEMBERSHIP',
  ) =>
    (
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', auth(owner))
        .expect(200)
    ).body.items;
  expect(await list(f.accountId)).toEqual([
    expect.objectContaining({ id: note.id, kind: note.kind }),
  ]);
  expect(await list(other.accountId)).toEqual([]);
  expect(await list(f.accountId, '/event-notifications/me')).toEqual([]);
  await request(app.getHttpServer())
    .delete('/notifications/' + note.id)
    .set('Authorization', auth(f.accountId))
    .expect(200);
  await db.$transaction((tx) =>
    producers.notifyMembershipApplicationSubmitted(tx, f.original),
  );
  expect(await list(f.accountId)).toEqual([]);
  const rows = await notices(f.accountId);
  expect(rows).toHaveLength(1);
  expect(rows[0].id).toBe(note.id);
  expect(rows[0].deletedAt).toBeInstanceOf(Date);
});

it('administrative invalidation prevents delayed restoration without repeating the original expiry', async () => {
  const { f, callback, grace } = await overdue(40);
  await ended(f, 'EXPIRED', 'TIMEOUT', /payment history/i);
  await clubs.archive(f.clubId);
  await callback('SUCCEEDED', offset(-minute, grace))();
  expect(await stored(f.id)).toMatchObject({
    status: 'CANCELED',
    endReason: 'CLUB_ARCHIVED',
  });
  await one(f, 'MEMBERSHIP_APPLICATION_EXPIRED');
  expect(
    (await notices(f.accountId)).filter(
      (n) => n.kind === 'MEMBERSHIP_ACTIVATED',
    ),
  ).toEqual([]);
  expect(
    await db.membership.count({ where: { sourceApplicationId: f.id } }),
  ).toBe(0);
});

it('does not notify a disabled applicant when live coverage policy is invalidated', async () => {
  const f = await apply();
  const before = await notices(f.accountId);
  await db.account.update({
    where: { id: f.accountId },
    data: { status: 'DISABLED' },
  });
  await clubs.archive(f.clubId);
  expect((await stored(f.id)).status).toBe('CANCELED');
  expect(await notices(f.accountId)).toEqual(before);
});
