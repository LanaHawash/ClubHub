import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { reminderSuite, hour } from './helpers/reminder-integration';
import { eventData } from './helpers/notification-fixtures';
import { ClubEligibilityService } from '../src/modules/clubs/club-eligibility.service';
import { ReminderExecutionService } from '../src/modules/notifications/reminder-execution.service';
import {
  REMINDER_PRODUCERS,
  ReminderScheduler,
} from '../src/modules/notifications/reminder.scheduler';
import { MembershipReminderProducer } from '../src/shared/notifications/membership-reminder.producer';
import { PaymentReminderProducer } from '../src/shared/notifications/payment-reminder.producer';
import { BoardReminderProducer } from '../src/shared/notifications/board-reminder.producer';
import { EventReminderProducer } from '../src/shared/notifications/event-reminder.producer';
import type { ReminderProducer } from '../src/shared/notifications/reminder-producer';

const setup = reminderSuite();
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('resolves the exact ordered singleton registry and suppresses test bootstrap', async () => {
  const { module } = await setup();
  const registry = module.get<ReminderProducer[]>(REMINDER_PRODUCERS);
  const expected = [
    module.get(MembershipReminderProducer),
    module.get(PaymentReminderProducer),
    module.get(BoardReminderProducer),
    module.get(EventReminderProducer),
  ];
  expect(registry).toHaveLength(4);
  expect(new Set(registry).size).toBe(4);
  expected.forEach((producer, i) => {
    expect(registry[i]).toBe(producer);
    expect(typeof producer.processBatches).toBe('function');
  });
  expect(Reflect.get(expected[0], 'eligibilityService')).toBe(
    module.get(ClubEligibilityService),
  );
  expect(module.get(ConfigService).get('NODE_ENV')).toBe('test');
  const run = jest
    .spyOn(module.get(ReminderExecutionService), 'run')
    .mockResolvedValue();
  module.get(ReminderScheduler).onApplicationBootstrap();
  expect(run).not.toHaveBeenCalled();
});

it('preserves a single concurrent activation and retries through the real registry after restart', async () => {
  const { module, db, student, clubId } = await setup();
  const registry = module.get<ReminderProducer[]>(REMINDER_PRODUCERS);
  const service = module.get(ReminderExecutionService);
  const restarted = new ReminderExecutionService(db);
  const event = await db.event.create({
    data: {
      ...eventData(clubId, 'Activation'),
      startsAt: hour(10),
      endsAt: hour(30),
      registrationDeadlineAt: hour(-2),
    },
  });
  await db.eventRegistration.create({
    data: {
      eventId: event.id,
      accountId: student.id,
      status: 'CONFIRMED',
      confirmedAt: hour(-3),
    },
  });
  const rows = () =>
    db.eventNotification.findMany({
      where: {
        eventId: event.id,
        recipientAccountId: student.id,
        kind: 'EVENT_STARTING_24_HOURS',
      },
    });
  expect(await db.reminderActivation.count()).toBe(0);
  await Promise.all([service.run(registry), restarted.run(registry)]);
  const activation = await db.reminderActivation.findMany();
  expect(activation).toHaveLength(1);
  expect(await rows()).toEqual([]);
  const reschedule = async (ms: number) =>
    db.event.update({
      where: { id: event.id },
      data: {
        startsAt: new Date(activation[0].activatedAt.getTime() + 86400000 + ms),
      },
    });
  await reschedule(1);
  const spies = registry.map((p) => jest.spyOn(p, 'processBatches'));
  spies[0].mockRejectedValueOnce(new Error('controlled producer failure'));
  const errors = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  await restarted.run(registry);
  expect(errors).toHaveBeenCalledWith(
    expect.stringContaining(registry[0].name),
    expect.any(String),
  );
  const order = spies.map((s) => {
    expect(s).toHaveBeenCalledTimes(1);
    return s.mock.invocationCallOrder[0];
  });
  expect(order).toEqual([...order].sort((a, b) => a - b));
  const first = await rows();
  expect(first).toHaveLength(1);
  await db.eventNotification.update({
    where: { id: first[0].id },
    data: { deletedAt: new Date() },
  });
  await service.run(registry);
  expect(await rows()).toEqual([
    expect.objectContaining({ id: first[0].id, deletedAt: expect.any(Date) }),
  ]);
  await reschedule(2);
  await Promise.all([restarted.run(registry), service.run(registry)]);
  expect(await rows()).toHaveLength(2);
  expect(await db.reminderActivation.findMany()).toEqual(activation);
});

it('passes the injected registry immediately and once per minute, recovers, drains and stops', async () => {
  const { module } = await setup();
  const scheduler = module.get(ReminderScheduler);
  const registry = module.get<ReminderProducer[]>(REMINDER_PRODUCERS);
  const config = module.get(ConfigService);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const run = jest
    .spyOn(module.get(ReminderExecutionService), 'run')
    .mockRejectedValueOnce(new Error('controlled scheduler failure'))
    .mockReturnValue(pending);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  jest.useFakeTimers();
  jest.spyOn(config, 'get').mockReturnValue('production');
  try {
    scheduler.onApplicationBootstrap();
    scheduler.onApplicationBootstrap();
    expect(jest.getTimerCount()).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toBe(registry);
    await jest.advanceTimersByTimeAsync(59999);
    expect(run).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(120000);
    expect(run).toHaveBeenCalledTimes(2);
    let closed = false;
    const stopping = scheduler.onModuleDestroy().then(() => {
      closed = true;
    });
    await Promise.resolve();
    expect(closed).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    release();
    await stopping;
    expect(closed).toBe(true);
    await jest.advanceTimersByTimeAsync(60000);
    expect(run).toHaveBeenCalledTimes(2);
  } finally {
    release();
    await scheduler.onModuleDestroy();
  }
});
