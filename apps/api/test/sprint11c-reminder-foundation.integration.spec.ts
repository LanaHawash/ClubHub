import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { AppModule } from '../src/app.module';
import type { Prisma } from '../src/generated/prisma/client';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { ReminderExecutionService } from '../src/modules/notifications/reminder-execution.service';
import { ReminderScheduler } from '../src/modules/notifications/reminder.scheduler';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import {
  buildNotificationDedupKey,
  persistNotification,
} from '../src/shared/notifications/notification-persistence';
import {
  getOrCreateReminderActivation,
  REMINDER_ACTIVATION_KEY,
} from '../src/shared/notifications/reminder-activation';
import type {
  ReminderProducer,
  ReminderExecutionContext,
} from '../src/shared/notifications/reminder-producer';
import {
  buildReminderOccurrenceId,
  getReminderScheduledTime,
  isUpcomingReminderDue,
} from '../src/shared/notifications/reminder-timing';
import { createStudents } from './helpers/notification-fixtures';
import { assertConnectedTestDatabase } from './helpers/test-database-safety';
import { assertTestCleanupAuthorized } from './helpers/test-database-isolation';
import {
  closeTestDatabaseResource,
  trackTestDatabaseResource,
} from './helpers/test-database-resource';

type Tx = Prisma.TransactionClient;
let app: INestApplication;
let db: PrismaService;
let execution: ReminderExecutionService;
let recipients: string[];
let sourceId: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = trackTestDatabaseResource(module.createNestApplication(), (a) =>
    a.close(),
  );
  db = app.get(PrismaService);
  assertTestCleanupAuthorized();
  await assertConnectedTestDatabase(db);
  await app.init();
  expect(await db.reminderActivation.count()).toBe(0);
  execution = app.get(ReminderExecutionService);
  recipients = (await createStudents(db, 2)).accounts.map((a) => a.id);
});
beforeEach(async () => {
  // The Jest environment isolates suites. Reset only this singleton between cases.
  await db.reminderActivation.deleteMany({
    where: { key: REMINDER_ACTIVATION_KEY },
  });
  sourceId = randomUUID();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});
afterAll(async () => {
  await closeTestDatabaseResource(app);
});

const initialize = () =>
  db.$transaction((tx) => getOrCreateReminderActivation(tx));
const activation = () =>
  db.reminderActivation.findUniqueOrThrow({
    where: { key: REMINDER_ACTIVATION_KEY },
  });
const producer = (
  process: ReminderProducer['process'],
  name = 'foundation',
): ReminderProducer => ({ name, process });
const notices = () =>
  db.eventNotification.findMany({ where: { targetReference: sourceId } });

function occurrence(
  recipientAccountId = recipients[0],
  milestone = 'first',
  scheduledFor = new Date('2030-01-01T00:00:00Z'),
) {
  return {
  recipientAccountId,
  context: 'PERSONAL' as const,
  category: 'EVENT' as const,
  kind: 'TEST_REMINDER',
    title: 'Test reminder',
    body: 'Test occurrence',
    targetReference: sourceId,
    transitionId: buildReminderOccurrenceId({
      sourceType: 'fixture',
      sourceId,
      milestone,
      scheduledFor,
    }),
  };
}
type Notice = ReturnType<typeof occurrence>;
const write = (tx: Tx, context: ReminderExecutionContext, input: Notice) =>
  persistNotification(tx, { ...input, occurredAt: context.now });

// Execution intentionally catches producer errors. Require evidence of every successful callback.
async function deliver(input: Notice, before?: (tx: Tx) => Promise<void>) {
  let finished = false;
  await execution.run([
    producer(async (tx, context) => {
      await before?.(tx);
      await write(tx, context, input);
      finished = true;
    }),
  ]);
  expect(finished).toBe(true);
}
async function expectDistinct(first: Notice, second: Notice) {
  await deliver(first);
  await deliver(second);
  const rows = await notices();
  expect(new Set(rows.map((row) => row.dedupKey)).size).toBe(2);
  expect(rows.map((row) => row.dedupKey).sort()).toEqual(
    [first, second].map(buildNotificationDedupKey).sort(),
  );
}

// Neither writer proceeds until two independent PostgreSQL sessions are in a transaction.
function rendezvous() {
  const pids = new Set<number>();
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async (tx: Tx) => {
    const [session] = await tx.$queryRaw<
      { pid: number }[]
    >`SELECT pg_backend_pid() AS pid`;
    pids.add(session.pid);
    if (pids.size === 2) release();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        ready,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Two database sessions did not overlap')),
            3000,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}
it('resolves execution and scheduler through the bootstrapped AppModule', () => {
  expect(execution).toBeInstanceOf(ReminderExecutionService);
  expect(app.get(ReminderScheduler)).toBeInstanceOf(ReminderScheduler);
});
it('creates one persisted activation on first use', async () => {
  expect(await db.reminderActivation.count()).toBe(0);
  const activatedAt = await initialize();
  expect(activatedAt).toBeInstanceOf(Date);
  expect(await db.reminderActivation.findMany()).toEqual([
    { key: REMINDER_ACTIVATION_KEY, activatedAt },
  ]);
});
it('returns the original timestamp on later initialization', async () => {
  const first = await initialize();
  await db.$queryRaw`SELECT 1 FROM pg_sleep(0.01)`;
  expect(await initialize()).toEqual(first);
  expect((await activation()).activatedAt).toEqual(first);
});
it('concurrent initializers in separate transactions agree on the single committed timestamp', async () => {
  const meet = rendezvous();
  const start = () =>
    db.$transaction(async (tx) => {
      await meet(tx);
      return getOrCreateReminderActivation(tx);
    });
  const timestamps = await Promise.all([start(), start()]);
  const rows = await db.reminderActivation.findMany();
  expect(rows).toHaveLength(1);
  expect(timestamps).toEqual([rows[0].activatedAt, rows[0].activatedAt]);
});
it('rolls back initialization when the owning transaction fails', async () => {
  await expect(
    db.$transaction(async (tx) => {
      await getOrCreateReminderActivation(tx);
      expect(await tx.reminderActivation.count()).toBe(1);
      throw Error('abort initialization');
    }),
  ).rejects.toThrow('abort initialization');
  expect(await db.reminderActivation.count()).toBe(0);
});
it('shares the persisted watermark with a new service instance', async () => {
  const seen: Date[] = [];
  const read = producer(async (_tx, context) => {
    seen.push(context.activationWatermark);
  });
  await execution.run([read]);
  const original = await activation();
  await new ReminderExecutionService(db).run([read]);
  expect(seen).toEqual([original.activatedAt, original.activatedAt]);
  expect(await activation()).toEqual(original);
});
it('leaves activation absent with an empty registry', async () => {
  await execution.run([]);
  expect(await db.reminderActivation.count()).toBe(0);
});
it('persists the same occurrence only once across runs', async () => {
  const input = occurrence();
  await deliver(input);
  const original = await notices();
  expect(original).toHaveLength(1);
  await deliver(occurrence());
  expect(await notices()).toEqual(original);
});
it('deduplicates two overlapping producers on separate connections', async () => {
  const errors = jest.spyOn(Logger.prototype, 'error');
  const meet = rendezvous();
  await Promise.all([deliver(occurrence(), meet), deliver(occurrence(), meet)]);
  expect(errors).not.toHaveBeenCalled();
  expect(await notices()).toHaveLength(1);
});
it('keeps different milestones for the same source and time', async () => {
  await expectDistinct(occurrence(), occurrence(recipients[0], 'second'));
});
it('keeps the same milestone after a one millisecond schedule change', async () => {
  await expectDistinct(
    occurrence(),
    occurrence(recipients[0], 'first', new Date('2030-01-01T00:00:00.001Z')),
  );
});
it('delivers an occurrence independently to each owner', async () => {
  await expectDistinct(occurrence(), occurrence(recipients[1]));
  expect((await notices()).map((n) => n.recipientAccountId).sort()).toEqual(
    [...recipients].sort(),
  );
});
it('retains the deleted row and its deduplication identity on retry', async () => {
  const input = occurrence();
  await deliver(input);
  const [original] = await notices();
  await app
    .get(NotificationsService)
    .deleteOwnNotification(original.id, input.recipientAccountId);
  const deleted = await notices();
  expect(deleted[0].deletedAt).toBeInstanceOf(Date);
  await deliver(input);
  expect(await notices()).toEqual(deleted);
});

async function runFailure(following: ReminderProducer[] = []) {
  const failed = occurrence();
  let inside: string | undefined;
  let watermark: Date | undefined;
  const errors = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  await execution.run([
    producer(async (tx, context) => {
      watermark = context.activationWatermark;
      await write(tx, context, failed);
      inside = (
        await tx.eventNotification.findUniqueOrThrow({
          where: { dedupKey: buildNotificationDedupKey(failed) },
        })
      ).id;
      throw Error('abort after insert');
    }, 'failing'),
    ...following,
  ]);
  expect(inside).toBeDefined();
  expect(errors).toHaveBeenCalledWith(
    expect.stringContaining('failing'),
    expect.stringContaining('abort after insert'),
  );
  return watermark;
}
it('rolls back a notification visible inside the failing transaction', async () => {
  await runFailure();
  expect(await notices()).toEqual([]);
});
it('commits a subsequent producer independently of the failed one', async () => {
  const next = occurrence(recipients[0], 'next');
  await runFailure([
    producer((tx, context) => write(tx, context, next), 'successful'),
  ]);
  expect(await notices()).toMatchObject([
    { dedupKey: buildNotificationDedupKey(next) },
  ]);
});
it('keeps the activation committed before the producer failed', async () => {
  const watermark = await runFailure();
  expect((await activation()).activatedAt).toEqual(watermark);
});

// Give the synthetic deadline cases an elapsed window without sleeping or relying on the host clock.
async function timed(
  window: 'before' | 'eligible' | 'at deadline' | 'past deadline',
) {
  const initial = await initialize();
  const activatedAt = new Date(initial.getTime() - 60000);
  await db.reminderActivation.update({
    where: { key: REMINDER_ACTIVATION_KEY },
    data: { activatedAt },
  });
  let evaluated: Date | undefined;
  await execution.run([
    producer(async (tx, context) => {
      const leadTimeMs =
        window === 'before' || window === 'eligible' ? 3600000 : 1000;
      const deadline =
        window === 'at deadline'
          ? context.now
          : window === 'past deadline'
            ? new Date(context.now.getTime() - 1)
            : new Date(
                activatedAt.getTime() +
                  leadTimeMs +
                  (window === 'before' ? -1 : 1),
              );
      const scheduledFor = getReminderScheduledTime(deadline, leadTimeMs);
      if (isUpcomingReminderDue({ ...context, deadline, leadTimeMs })) {
        await write(
          tx,
          context,
          occurrence(recipients[0], 'upcoming', scheduledFor),
        );
      }
      evaluated = context.activationWatermark;
    }),
  ]);
  expect(evaluated).toEqual(activatedAt);
  return notices();
}
it('suppresses a due occurrence scheduled one millisecond before deployment', async () => {
  expect(await timed('before')).toEqual([]);
});
it('persists an eligible occurrence scheduled one millisecond after activation', async () => {
  expect(await timed('eligible')).toHaveLength(1);
});
it.each(['at deadline', 'past deadline'] as const)(
  'suppresses upcoming reminders %s',
  async (window) => {
    expect(await timed(window)).toEqual([]);
  },
);
it('passes PostgreSQL time even when the host wall clock is wrong', async () => {
  const samples: { start: Date; now: Date; end: Date }[] = [];
  jest.useFakeTimers({
    now: new Date('2001-01-01T00:00:00Z'),
    doNotFake: [
      'nextTick',
      'queueMicrotask',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
      'hrtime',
      'performance',
    ],
  });
  await execution.run([
    producer(async (tx, context) => {
      const [bounds] = await tx.$queryRaw<
        { start: Date; end: Date }[]
      >`SELECT transaction_timestamp() AS "start", clock_timestamp() AS "end"`;
      samples.push({ ...bounds, now: context.now });
    }),
  ]);
  expect(samples).toHaveLength(1);
  const { start, now, end } = samples[0];
  expect(now.getTime()).toBeGreaterThanOrEqual(start.getTime());
  expect(now.getTime()).toBeLessThanOrEqual(end.getTime());
  expect(now.getTime()).not.toBe(Date.now());
});
