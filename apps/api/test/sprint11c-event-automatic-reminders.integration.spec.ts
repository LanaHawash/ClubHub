import { hour, reminderSuite } from './helpers/reminder-integration';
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
