import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ReminderExecutionService } from './reminder-execution.service';
import { ReminderScheduler } from './reminder.scheduler';

describe('ReminderScheduler', () => {
  const intervalMs = 60_000;

  const get = jest.fn();
  const run = jest.fn();

  const config = {
    get,
  } as unknown as ConfigService;

  const execution = {
    run,
  } as unknown as ReminderExecutionService;

  const producer = {
    name: 'test-producer',
    process: jest.fn(),
  };

  let scheduler: ReminderScheduler;

  function registerProducer(): void {
    Object.defineProperty(scheduler, 'producers', {
      value: [producer],
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();

    get.mockReturnValue('development');
    run.mockResolvedValue(undefined);

    jest.spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    scheduler = new ReminderScheduler(
      config,
      execution,
    );
  });

  afterEach(async () => {
    await scheduler.onModuleDestroy();

    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('remains inactive without producers', async () => {
    scheduler.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(intervalMs);

    expect(run).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('is disabled in the test environment', async () => {
    registerProducer();

    get.mockReturnValue('test');

    scheduler.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(intervalMs);

    expect(run).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('executes immediately on bootstrap', () => {
    registerProducer();

    scheduler.onApplicationBootstrap();

    expect(run).toHaveBeenCalledTimes(1);

    expect(run).toHaveBeenCalledWith([producer]);
  });

  it('executes every 60 seconds', async () => {
    registerProducer();

    scheduler.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(intervalMs - 1);

    expect(run).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1);

    expect(run).toHaveBeenCalledTimes(2);

    await jest.advanceTimersByTimeAsync(intervalMs);

    expect(run).toHaveBeenCalledTimes(3);
  });

  it('does not create duplicate timers', () => {
    registerProducer();

    scheduler.onApplicationBootstrap();
    scheduler.onApplicationBootstrap();

    expect(run).toHaveBeenCalledTimes(1);

    expect(jest.getTimerCount()).toBe(1);
  });

  it('prevents overlapping executions', async () => {
    registerProducer();

    let finish!: () => void;

    run.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    scheduler.onApplicationBootstrap();

    try {
      await jest.advanceTimersByTimeAsync(
        intervalMs * 2,
      );

      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      finish();
    }

    await jest.advanceTimersByTimeAsync(intervalMs);

    expect(run).toHaveBeenCalledTimes(2);
  });

  it('logs execution failures', async () => {
    registerProducer();

    run.mockRejectedValueOnce(
      new Error('Execution failed'),
    );

    scheduler.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(0);

    expect(Logger.prototype.error).toHaveBeenCalledWith(
      'Automatic reminder execution failed.',
      expect.any(String),
    );
  });

  it('continues after an execution failure', async () => {
    registerProducer();

    run.mockRejectedValueOnce(
      new Error('Execution failed'),
    );

    scheduler.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(intervalMs);

    expect(run).toHaveBeenCalledTimes(2);
  });

  it('clears the timer on shutdown', async () => {
    registerProducer();

    scheduler.onApplicationBootstrap();

    expect(jest.getTimerCount()).toBe(1);

    await scheduler.onModuleDestroy();

    expect(jest.getTimerCount()).toBe(0);
  });

  it('waits for active execution before completing shutdown', async () => {
    registerProducer();

    let finish!: () => void;

    run.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    scheduler.onApplicationBootstrap();

    let shutdownCompleted = false;

    const shutdown = scheduler
      .onModuleDestroy()
      .then(() => {
        shutdownCompleted = true;
      });

    try {
      await Promise.resolve();

      expect(shutdownCompleted).toBe(false);
    } finally {
      finish();
      await shutdown;
    }

    expect(shutdownCompleted).toBe(true);
  });

  it('does not execute again after shutdown', async () => {
    registerProducer();

    scheduler.onApplicationBootstrap();

    await scheduler.onModuleDestroy();

    await jest.advanceTimersByTimeAsync(
      intervalMs * 3,
    );

    scheduler.onApplicationBootstrap();

    expect(run).toHaveBeenCalledTimes(1);

    expect(jest.getTimerCount()).toBe(0);
  });
});