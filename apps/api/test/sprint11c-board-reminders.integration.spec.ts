import { hour, reminderSuite } from './helpers/reminder-integration';
import {
  getLocalBoardDate,
  addBoardCalendarDays,
} from '../src/shared/membership/board-term';
import { BoardReminderProducer } from '../src/shared/notifications/board-reminder.producer';
import { PaymentReminderProducer } from '../src/shared/notifications/payment-reminder.producer';
const setup = reminderSuite();
const day = (n: number) =>
  addBoardCalendarDays(getLocalBoardDate(new Date()), n);
async function fixture() {
  const { db, student, clubId, staff } = await setup();
  const studentId = student.universityStudentId;
  const rows = () =>
    db.eventNotification.findMany({
      where: { recipientAccountId: student.id },
    });
  const run = (activationWatermark = hour(-240)) =>
    new BoardReminderProducer().processBatches(db, {
      now: new Date(),
      activationWatermark,
    });
  const term = (start: number, end: number, endedAt: Date | null = null) =>
    db.boardAppointment.create({
      data: {
        clubId,
        studentId,
        position: 'President',
        startDate: day(start),
        endDate: day(end),
        createdAt: hour(-720),
        endedAt,
      },
    });
  return { db, student, clubId, staff, studentId, rows, run, term };
}
async function nomination(hours = 10) {
  const f = await fixture();
  const { db, clubId, studentId, staff } = f;
  await db.clubMembershipSettings.create({
    data: {
      clubId,
      pendingFirstTimeFee: 30,
      pendingRenewalFee: 20,
      currency: 'ILS',
    },
  });
  const fee = await db.clubMembershipFeeVersion.create({
    data: {
      clubId,
      firstTimeFee: 30,
      renewalFee: 20,
      currency: 'ILS',
      effectiveAt: hour(-100),
    },
  });
  const deadlineAt = hour(hours);
  const nominatedAt = new Date(deadlineAt.getTime() - 72 * 3600000);
  const n = await db.boardNomination.create({
    data: {
      clubId,
      studentId,
      position: 'President',
      proposedStartDate: day(5),
      proposedEndDate: day(100),
      nominatedById: staff.id,
      nominatedAt,
      deadlineAt,
      reason: 'NO_MEMBERSHIP',
    },
  });
  const application = await db.membershipApplication.create({
    data: {
      clubId,
      studentId,
      kind: 'BOARD_ONBOARDING',
      boardNominationId: n.id,
      feeType: 'FIRST_TIME',
      quotedAmount: 30,
      feeVersionId: fee.id,
      submittedAt: nominatedAt,
      paymentDeadlineAt: deadlineAt,
      originalDeadlineAt: deadlineAt,
    },
  });
  return {
    ...f,
    n,
    application,
    run: (activationWatermark = hour(-72)) =>
      new PaymentReminderProducer().processBatches(db, {
        now: new Date(),
        activationWatermark,
      }),
  };
}
it('combines nomination and onboarding payment across concurrent runs and deletion', async () => {
  const f = await nomination();
  await Promise.all([f.run(), f.run()]);
  expect(await f.rows()).toEqual([
    expect.objectContaining({
      category: 'BOARD',
      kind: 'BOARD_NOMINATION_EXPIRING_24_HOURS',
      targetReference: 'membership-application:' + f.application.id,
    }),
  ]);
  const [row] = await f.rows();
  await f.db.eventNotification.update({
    where: { id: row.id },
    data: { deletedAt: new Date() },
  });
  await f.run();
  expect((await f.rows()).map((r) => r.id)).toEqual([row.id]);
  expect(
    await f.db.membershipApplication.findUniqueOrThrow({
      where: { id: f.application.id },
    }),
  ).toEqual(f.application);
});
it.each(['QUALIFIED', 'WITHDRAWN', 'EXPIRED', 'PAYMENT_PROCESSING'] as const)(
  'suppresses %s nominations',
  async (status) => {
    const f = await nomination();
    await f.db.boardNomination.update({
      where: { id: f.n.id },
      data: {
        status,
        ...(status === 'QUALIFIED'
          ? {
              boardAppointmentId: (await f.term(5, 100)).id,
              qualifiedAt: hour(-1),
            }
          : {}),
        ...(status === 'WITHDRAWN' ? { withdrawnAt: hour(-1) } : {}),
        ...(status === 'EXPIRED' ? { expiredAt: hour(-1) } : {}),
      },
    });
    await f.run();
    expect(await f.rows()).toEqual([]);
  },
);
it.each([-1, 30])(
  'suppresses pending nomination with %i hours remaining',
  async (h) => {
    const f = await nomination(h);
    await f.run();
    expect(await f.rows()).toEqual([]);
  },
);
it.each(['disabled', 'archived', 'watermark'])(
  'suppresses nomination for %s',
  async (reason) => {
    const f = await nomination();
    if (reason === 'disabled')
      await f.db.account.update({
        where: { id: f.student.id },
        data: { status: 'DISABLED' },
      });
    if (reason === 'archived')
      await f.db.club.update({
        where: { id: f.clubId },
        data: { status: 'ARCHIVED' },
      });
    await f.run(
  reason === 'watermark' ? hour(-1) : undefined,
);

const rows = await f.rows();

if (reason === 'archived') {
  expect(rows).toHaveLength(1);

  expect(rows[0]).toEqual(
    expect.objectContaining({
      kind: 'BOARD_NOMINATION_WITHDRAWN',
      category: 'BOARD',
      context: 'PERSONAL',
      contextClubId: null,
      eventId: null,
      title: 'Board nomination withdrawn',
      targetReference: expect.stringMatching(
        /^board-nomination:[0-9a-f-]{36}$/i,
      ),
      body: expect.stringContaining(
        'because the club was archived',
      ),
    }),
  );
} else {
  expect(rows).toEqual([]);
}
  },
);
it('uses shortened nomination deadline before payment cutoff', async () => {
  const f = await nomination(48);
  await f.run();
  expect(await f.rows()).toHaveLength(0);
  // Move the whole 72-hour window. The database forbids editing just its end.
  const deadlineAt = hour(5);
  await f.db.boardNomination.update({
    where: { id: f.n.id },
    data: {
      deadlineAt,
      nominatedAt: new Date(deadlineAt.getTime() - 72 * 3600000),
    },
  });
  await f.run();
  expect((await f.rows()).map((r) => r.kind)).toEqual([
    'BOARD_NOMINATION_EXPIRING_24_HOURS',
  ]);
});
it.each([
  [0, 30, false, 'STARTED'],
  [2, 30, false, null],
  [-20, 5, false, 'ENDING_7_DAYS'],
  [-20, -1, false, 'ENDED'],
  [-20, 30, true, 'ENDED'],
  [-20, -15, false, null],
] as const)(
  'term start %i end %i early %s yields %s',
  async (start, end, early, expected) => {
    const f = await fixture();
    const seat = await f.term(start, end, early ? hour(-1) : null);
    await Promise.all([f.run(), f.run()]);
    await f.run();
    expect(await f.rows()).toEqual(
      expected
        ? [
            expect.objectContaining({
              category: 'BOARD',
              kind: 'BOARD_TERM_' + expected,
              targetReference: 'board-appointment:' + seat.id,
            }),
          ]
        : [],
    );
    expect(
      await f.db.boardAppointment.findUniqueOrThrow({ where: { id: seat.id } }),
    ).toEqual(seat);
  },
);
it.each(['disabled', 'archived', 'watermark'])(
  'suppresses board term start for %s',
  async (reason) => {
    const f = await fixture();
    await f.term(-1, 30);
    if (reason === 'disabled')
      await f.db.account.update({
        where: { id: f.student.id },
        data: { status: 'DISABLED' },
      });
    if (reason === 'archived')
      await f.db.club.update({
        where: { id: f.clubId },
        data: { status: 'ARCHIVED' },
      });
    await f.run(reason === 'watermark' ? hour(-1) : undefined);
    expect(await f.rows()).toEqual([]);
  },
);
it('reschedules term warning once for a changed inclusive end date', async () => {
  const f = await fixture();
  const seat = await f.term(-20, 4);
  await f.run();
  await f.db.boardAppointment.update({
    where: { id: seat.id },
    data: { endDate: day(5) },
  });
  await f.run();
  await f.run();
  expect((await f.rows()).map((r) => r.kind)).toEqual(
    Array(2).fill('BOARD_TERM_ENDING_7_DAYS'),
  );
});

it('rolls back a failing board candidate and commits the next eligible candidate', async () => {
  const a = await fixture(),
    b = await fixture();
  const first = await a.term(0, 30),
    second = await b.term(0, 30);
  const [bad, good] = first.id < second.id ? [a, b] : [b, a];
  const producer = new BoardReminderProducer();
  // Inject a failure after the real insert, inside the candidate transaction.
  const internal = producer as unknown as {
    processAppointment: (
      tx: unknown,
      id: string,
      context: unknown,
    ) => Promise<void>;
  };
  const original = internal.processAppointment.bind(producer);
  const broken = [first.id, second.id].sort()[0];
  const mock = jest
    .spyOn(internal, 'processAppointment')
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
