import { hour, reminderSuite } from './helpers/reminder-integration';
import {
  getLocalBoardDate,
  addBoardCalendarDays,
} from '../src/shared/membership/board-term';
import { resolveEventExpenseConclusion } from '../src/shared/events/event-expense-conclusion';
import { evaluateEventExpenseWindow } from '../src/shared/events/event-expense-window';
import * as eventLock from '../src/shared/events/event-lock';
import { EventFinancesService } from '../src/modules/events/event-finances.service';
import { eventData } from './helpers/notification-fixtures';
import { EventReminderProducer } from '../src/shared/notifications/event-reminder.producer';
import { EventAttendanceService } from '../src/modules/events/event-attendance.service';
import { ClubAdminAssignmentsService } from '../src/modules/clubs/club-admin-assignments.service';
import type { Prisma } from '../src/generated/prisma/client';
const setup = reminderSuite();
const starting = 'EVENT_STARTING_24_HOURS';
const withdrawal = 'EVENT_EXCEPTIONAL_WITHDRAWAL_DUE_24_HOURS';
const expense = 'EVENT_EXPENSES_DUE_24_HOURS';
const attendance = 'EVENT_ATTENDANCE_READY';
const certificate = 'EVENT_CERTIFICATES_READY';

async function fixture(
  start = 10,
  cert = false,
  end: number | null = start + 2,
) {
  const f = await setup();
  const { db, module, clubId, student, admin, staff } = f;
  const event = await db.event.create({
    data: {
      ...eventData(clubId, 'Workshop'),
      startsAt: hour(start),
      endsAt: end === null ? null : hour(end),
      registrationDeadlineAt: hour(start - 12),
      publishedAt: hour(-300),
      deliveryMode: cert ? 'ONLINE' : 'IN_PERSON',
      issuesCertificate: cert,
      isFree: true,
      revision: 2,
    },
  });
  const eventId = event.id;
  const registration = await db.eventRegistration.create({
    data: {
      eventId,
      accountId: student.id,
      status: 'CONFIRMED',
      registeredRevision: 1,
      confirmedAt: hour(-250),
      registeredAt: hour(-250),
    },
  });
  const revise = () =>
    db.eventRevision.create({
      data: {
        eventId,
        baseRevision: 1,
        proposedRevision: 2,
        round: 1,
        snapshot: {},
        state: 'APPLIED',
        createdById: staff.id,
        resolvedAt: hour(-200),
      },
    });
  const change = (data: Prisma.EventUncheckedUpdateInput) =>
    db.event.update({ where: { id: eventId }, data });
  const rows = () =>
    db.eventNotification.findMany({
      where: {
        eventId,
        kind: { in: [starting, withdrawal, expense, attendance, certificate] },
      },
    });
  const run = (activationWatermark = hour(-220)) =>
    new EventReminderProducer().processBatches(db, {
      now: new Date(),
      activationWatermark,
    });
  async function assign() {
    const studentId = admin.universityStudentId;
    await db.membership.create({
      data: {
        clubId,
        studentId,
        activatedAt: hour(-480),
        expiresAt: hour(8600),
      },
    });
    const seat = await db.boardAppointment.create({
      data: {
        clubId,
        studentId,
        position: 'President',
        startDate: hour(-470),
        endDate: hour(4000),
      },
    });
    await module
      .get(ClubAdminAssignmentsService)
      .assignAdmin(
        clubId,
        { boardAppointmentId: seat.id, position: 'PRESIDENT' },
        staff.id,
      );
  }
  const expected = (
    kind: string,
    recipientAccountId = admin.id,
    category = 'EVENT',
  ) =>
    expect.objectContaining({
      kind,
      recipientAccountId,
      category,
      targetReference: 'event:' + eventId,
    });
  return {
    ...f,
    event,
    eventId,
    registration,
    revise,
    change,
    rows,
    run,
    assign,
    expected,
  };
}

it('delivers once to a confirmed participant across concurrent runs and restart without state changes', async () => {
  const f = await fixture();
  await Promise.all([f.run(), f.run()]);
  await f.run();
  expect(await f.rows()).toEqual([f.expected(starting, f.student.id)]);
  expect(
    await f.db.event.findUniqueOrThrow({ where: { id: f.eventId } }),
  ).toEqual(f.event);
  expect(
    await f.db.eventRegistration.findUniqueOrThrow({
      where: { id: f.registration.id },
    }),
  ).toEqual(f.registration);
});
it.each(['CANCELLED', 'EXPIRED', 'PENDING_PAYMENT'] as const)(
  'excludes %s registration from upcoming and exceptional reminders',
  async (status) => {
    const f = await fixture();
    await f.revise();
    await f.db.eventRegistration.update({
      where: { id: f.registration.id },
      data: {
        status,
        ...(status === 'PENDING_PAYMENT'
          ? {
              amountDue: 10,
              paymentStatus: 'PENDING',
              paymentDeadlineAt: hour(2),
            }
          : {
              endReason:
                status === 'EXPIRED'
                  ? 'PAYMENT_DEADLINE_EXPIRED'
                  : 'VOLUNTARY_WITHDRAWAL',
              cancelledAt: hour(-1),
            }),
      },
    });
    await f.run();
    expect(await f.rows()).toEqual([]);
  },
);
it.each(['disabled', 'cancelled', 'activation', 'started', 'outside'])(
  'suppresses both participant reminders when %s',
  async (reason) => {
    const f = await fixture(
      reason === 'started' ? -1 : reason === 'outside' ? 30 : 8,
    );
    await f.revise();
    if (reason === 'disabled')
      await f.db.account.update({
        where: { id: f.student.id },
        data: { status: 'DISABLED' },
      });
    if (reason === 'cancelled') await f.change({ cancelledAt: hour(-1) });
    await f.run(reason === 'activation' ? hour(-1) : undefined);
    expect(await f.rows()).toEqual([]);
  },
);
it('uses current start for both reminders and distinguishes changed deadlines', async () => {
  const f = await fixture(40);
  await f.revise();
  await f.run();
  expect(await f.rows()).toEqual([]);
  for (const h of [8, 12]) {
    await f.change({ startsAt: hour(h) });
    await f.run();
    await f.run();
    expect((await f.rows()).map((r) => r.kind).sort()).toEqual(
      Array(h === 8 ? 1 : 2)
        .fill([starting, withdrawal])
        .flat()
        .sort(),
    );
  }
});
it('suppresses consumed exceptional entitlement for the same generation', async () => {
  const f = await fixture();
  await f.revise();
  await f.db.eventWithdrawalRequest.create({
    data: {
      registrationId: f.registration.id,
      generation: 1,
      requestedById: f.student.id,
      kind: 'MATERIAL_CHANGE',
      status: 'COMPLETED',
      deadlineAt: f.event.startsAt!,
    },
  });
  await f.run();
  expect(await f.rows()).toEqual([f.expected(starting, f.student.id)]);
});
it('recalculates the 168-hour expense cutoff and targets only primary admins', async () => {
  const f = await fixture(-180, false, -140);
  await f.assign();
  await f.run();
  expect(await f.rows()).toEqual([]);
  await f.change({ endsAt: hour(-150) });
  await f.run();
  await f.run();
  expect(await f.rows()).toEqual([f.expected(expense)]);
});
it.each(['filed', 'expired', 'cancelled', 'revoked'])(
  'suppresses expense reminder when %s',
  async (reason) => {
    const f = await fixture(-180, false, reason === 'expired' ? -170 : -152);
    await f.assign();
    if (reason === 'filed') await f.change({ expensesFiledAt: hour(-1) });
    if (reason === 'cancelled') await f.change({ cancelledAt: hour(-1) });
    if (reason === 'revoked')
      await f.db.clubAdminAssignment.updateMany({
        where: { clubId: f.clubId },
        data: { revokedAt: new Date(), revokedById: f.staff.id },
      });
    await f.run();
    expect(await f.rows()).toEqual([]);
  },
);
it('uses authoritative startsAt expense fallback without an explicit end', async () => {
  const f = await fixture(-150, false, null);
  await f.assign();
  const summary = await f.module
    .get(EventFinancesService)
    .getFinances(f.eventId, f.admin.id);
  expect(summary.expenseWindow).toMatchObject({
    canFileExpenses: true,
    closesAt: new Date(f.event.startsAt!.getTime() + 168 * 3600000),
  });
  await f.run();
  expect(await f.rows()).toEqual([f.expected(expense)]);
});
it.each([
  'disabled admin',
  'cancelled',
  'in progress',
  'no certificates',
  'historical',
])('suppresses attendance for %s', async (reason) => {
  const f = await fixture(
    -5,
    reason !== 'no certificates',
    reason === 'in progress' ? 1 : -3,
  );
  await f.assign();
  if (reason === 'disabled admin')
    await f.db.account.update({
      where: { id: f.admin.id },
      data: { status: 'DISABLED' },
    });
  if (reason === 'cancelled') await f.change({ cancelledAt: hour(-1) });
  await f.run(reason === 'historical' ? hour(-1) : undefined);
  expect(await f.rows()).toEqual([]);
});
it('prompts authorized admins once after conclusion for incomplete attendance', async () => {
  const f = await fixture(-6, true);
  await f.assign();
  await f.run();
  await f.run();
  expect(await f.rows()).toEqual([
    f.expected(attendance, f.admin.id, 'ATTENDANCE'),
  ]);
});
it.each(['present', 'absent', 'issued', 'disabled admin'])(
  'distinguishes admin issuance from student availability for %s',
  async (reason) => {
    const f = await fixture(-6, true);
    await f.assign();
    if (reason !== 'absent')
      await f.db.attendance.create({
        data: {
          registrationId: f.registration.id,
          generation: 1,
          eventRevision: 2,
          status: 'PRESENT',
          method: 'MANUAL',
          participationType: 'ATTENDEE',
          markedByAccountId: f.admin.id,
          markedAt: hour(-5),
        },
      });
    const result = await f.module
      .get(EventAttendanceService)
      .finalizeAttendance(f.eventId, f.admin.id);
    expect(result.presentCount).toBe(reason === 'absent' ? 0 : 1);
    const studentNotices = () =>
      f.db.eventNotification.findMany({
        where: { eventId: f.eventId, recipientAccountId: f.student.id },
        orderBy: { id: 'asc' },
      });
    const before = await studentNotices();
    if (reason === 'issued')
      await f.change({
        certificatesIssuedAt: new Date(),
        certificatesIssuedByAccountId: f.admin.id,
      });
    if (reason === 'disabled admin')
      await f.db.account.update({
        where: { id: f.admin.id },
        data: { status: 'DISABLED' },
      });
    await f.run();
    await f.run();
    expect(await f.rows()).toEqual(
      reason === 'issued' || reason === 'disabled admin'
        ? []
        : [f.expected(certificate, f.admin.id, 'CERTIFICATE')],
    );
    expect(await studentNotices()).toEqual(before);
    expect(
      await f.db.certificate.count({
        where: { registrationId: f.registration.id },
      }),
    ).toBe(0);
  },
);

it('rolls back a failing event candidate and commits the next eligible candidate', async () => {
  const a = await fixture(),
    b = await fixture();
  const first = a.event,
    second = b.event;
  const [bad, good] = first.id < second.id ? [a, b] : [b, a];
  const producer = new EventReminderProducer();
  // Inject a failure after the real insert, inside the candidate transaction.
  const internal = producer as unknown as {
    processEvent: (tx: unknown, id: string, context: unknown) => Promise<void>;
  };
  const original = internal.processEvent.bind(producer);
  const broken = [first.id, second.id].sort()[0];
  const mock = jest
    .spyOn(internal, 'processEvent')
    .mockImplementation(async (tx, id, ctx) => {
      await original(tx, id, ctx);
      if (id === broken) throw new Error('controlled rollback');
    });
  try {
    await expect(
      producer.processBatches(a.db, {
        now: new Date(),
        activationWatermark: hour(-240),
      }),
    ).rejects.toThrow(/1 .*reminder candidates failed/);
    expect(await bad.rows()).toEqual([]);
    expect(await good.rows()).toHaveLength(1);
  } finally {
    mock.mockRestore();
  }
  await bad.run();
  expect(await bad.rows()).toHaveLength(1);
  expect(await good.rows()).toHaveLength(1);
});
it.each(['endDate', 'startDate'])(
  'uses Hebron midnight after %s, rechecks changed dates and deduplicates',
  async (source) => {
    const f = await fixture(-200, false, null);
    await f.assign();
    const day = (n: number) =>
      addBoardCalendarDays(getLocalBoardDate(new Date()), n);
    const dates = (n: number) =>
      source === 'endDate'
        ? { startDate: day(-10), endDate: day(n) }
        : { startsAt: null, startDate: day(n), endDate: null };
    await f.change(dates(-8));
    await f.run();
    expect(await f.rows()).toEqual([]);
    await f.change(dates(-6));
    await f.run();
    expect(await f.rows()).toEqual([]);
    await f.change(dates(-7));
    const summary = await f.module
      .get(EventFinancesService)
      .getFinances(f.eventId, f.admin.id);
    expect(summary.expenseWindow.canFileExpenses).toBe(true);
    await Promise.all([f.run(), f.run()]);
    await f.run();
    expect(await f.rows()).toEqual([f.expected(expense)]);
  },
);
it('prioritizes exact end over conflicting calendar end, then calendar end over start', async () => {
  const f = await fixture(-152, false, -140);
  await f.assign();
  await f.change({
    endDate: addBoardCalendarDays(getLocalBoardDate(new Date()), -7),
  });
  await f.run();
  expect(await f.rows()).toEqual([]);
  await f.change({
    endsAt: null,
    endDate: addBoardCalendarDays(getLocalBoardDate(new Date()), -5),
  });
  await f.run();
  expect(await f.rows()).toEqual([]);
});
it.each([
  [0, 0],
  [144 * 3600000 - 1, 0],
  [144 * 3600000, 1],
  [168 * 3600000 - 1, 1],
  [168 * 3600000, 0],
])(
  'checks locked expense time at %i ms from conclusion',
  async (elapsed, count) => {
    const f = await fixture(-180, false, -150);
    await f.assign();
    const now = new Date(f.event.endsAt!.getTime() + elapsed);
    const clock = jest
      .spyOn(eventLock, 'getEventTransactionTime')
      .mockResolvedValue(now);
    try {
      const state = evaluateEventExpenseWindow(
        { ...f.event, conclusionAt: f.event.endsAt },
        now,
      );
      expect(state.canFileExpenses).toBe(elapsed < 168 * 3600000);
      await new EventReminderProducer().processBatches(f.db, {
        now,
        activationWatermark: hour(-250),
      });
      expect(await f.rows()).toHaveLength(count);
    } finally {
      clock.mockRestore();
    }
  },
);
it.each([
  ['2024-04-20', '2024-04-20T21:00:00.000Z'],
  ['2024-10-26', '2024-10-26T22:00:00.000Z'],
])(
  'resolves the midnight after Hebron transition day %s',
  async (date, expected) => {
    const { db } = await setup();
    for (const source of ['endDate', 'startDate']) {
      const conclusion = await resolveEventExpenseConclusion(db, {
        startsAt: null,
        endsAt: null,
        startDate: null,
        endDate: null,
        [source]: new Date(date),
      });
      expect(conclusion?.toISOString()).toBe(expected);
      const window = evaluateEventExpenseWindow(
        {
          status: 'PUBLISHED',
          cancelledAt: null,
          expensesFiledAt: null,
          conclusionAt: conclusion,
        },
        conclusion!,
      );
      expect(window.closesAt!.getTime() - conclusion!.getTime()).toBe(
        168 * 3600000,
      );
    }
  },
);
it.each(['captured', 'voluntary', 'completed'])(
  'checks paid exceptional withdrawal against %s evidence without financial mutations',
  async (mode) => {
    const f = await fixture();
    await f.assign();
    await f.revise();
    await f.change({ isFree: false, memberFee: 20, nonMemberFee: 20 });
    const registrationId = f.registration.id;
    const registration = await f.db.eventRegistration.update({
      where: { id: registrationId },
      data: {
        paymentStatus: mode === 'completed' ? 'REFUNDED' : 'PAID',
        amountDue: 20,
        quotedTier: 'NON_MEMBER',
        ...(mode === 'completed'
          ? {
              status: 'CANCELLED',
              endReason: 'VOLUNTARY_WITHDRAWAL',
              cancelledAt: hour(-1),
            }
          : {}),
      },
    });
    const payment = await f.db.payment.create({
      data: {
        eventRegistrationId: registrationId,
        eventRegistrationGeneration: 1,
        method: 'IN_PERSON',
        provider: 'MANUAL',
        status: mode === 'completed' ? 'REFUNDED' : 'CONFIRMED',
        amount: 20,
        confirmedAt: hour(-250),
        confirmedByAccountId: f.admin.id,
      },
    });
    if (mode !== 'captured') {
      const request = await f.db.eventWithdrawalRequest.create({
        data: {
          registrationId,
          generation: 1,
          requestedById: f.student.id,
          kind: 'VOLUNTARY',
          status: mode === 'completed' ? 'COMPLETED' : 'APPROVED',
          requestedAt: hour(-230),
          decidedAt: hour(-220),
          decidedById: f.admin.id,
          deadlineAt: f.event.registrationDeadlineAt!,
        },
      });
      await f.db.eventRefund.create({
        data: {
          paymentId: payment.id,
          registrationId,
          generation: 1,
          withdrawalRequestId: request.id,
          reason: 'VOLUNTARY',
          amount: 20,
          method: 'IN_PERSON',
          status: mode === 'completed' ? 'COMPLETED' : 'REQUIRED',
          requestedAt: hour(-220),
          idempotencyKey: 'event-refund:' + payment.id,
          ...(mode === 'completed'
            ? { completedAt: hour(-1), completedById: f.admin.id }
            : {}),
        },
      });
    }
    const refunds = () =>
      f.db.eventRefund.findMany({ where: { registrationId } });
    const before = await refunds();
    await f.run();
    await f.run();
    expect((await f.rows()).filter((r) => r.kind === withdrawal)).toEqual(
      mode === 'completed' ? [] : [f.expected(withdrawal, f.student.id)],
    );
    expect(await refunds()).toEqual(before);
    expect(
      await f.db.payment.findUniqueOrThrow({ where: { id: payment.id } }),
    ).toEqual(payment);
    expect(
      await f.db.eventRegistration.findUniqueOrThrow({
        where: { id: registrationId },
      }),
    ).toEqual(registration);
  },
);
