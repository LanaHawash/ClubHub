import { Logger } from '@nestjs/common';

import { PrismaService } from '../../shared/prisma/prisma.service';

import { ReminderExecutionService } from './reminder-execution.service';

describe('ReminderExecutionService', () => {
  const activationWatermark = new Date(
    '2026-12-23T00:00:00.000Z',
  );

  const now = new Date(
    '2026-12-24T10:00:00.000Z',
  );

  const activationTx = {
    $executeRaw: jest.fn(),
    reminderActivation: {
      findUniqueOrThrow: jest.fn(),
    },
  };

  const producerTx = {
    $queryRaw: jest.fn(),
  };

  const transaction = jest.fn();

  const prisma = {
    $transaction: transaction,
  } as unknown as PrismaService;

  let service: ReminderExecutionService;

  function createProducer(name = 'test-producer') {
    return {
      name,
      process: jest.fn().mockResolvedValue(undefined),
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();

    activationTx.$executeRaw.mockResolvedValue(1);

    activationTx.reminderActivation.findUniqueOrThrow
      .mockResolvedValue({ activatedAt: activationWatermark });

    producerTx.$queryRaw.mockResolvedValue([{ now }]);

    transaction
      .mockImplementationOnce((callback) =>
        callback(activationTx),
      )
      .mockImplementation((callback) =>
        callback(producerTx),
      );

    jest.spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    service = new ReminderExecutionService(prisma);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not initialize activation without producers', async () => {
    await service.run([]);

    expect(transaction).not.toHaveBeenCalled();
  });

  it('initializes activation before executing a producer', async () => {
    const producer = createProducer();

    await service.run([producer]);

    expect(activationTx.$executeRaw)
      .toHaveBeenCalledTimes(1);

    expect(
      activationTx.$executeRaw.mock.invocationCallOrder[0],
    ).toBeLessThan(
      producer.process.mock.invocationCallOrder[0],
    );
  });

  it('passes the persisted activation and database time', async () => {
    const producer = createProducer();

    await service.run([producer]);

    expect(producerTx.$queryRaw)
      .toHaveBeenCalledTimes(1);

    expect(producer.process).toHaveBeenCalledWith(
      producerTx,
      {
        now,
        activationWatermark,
      },
    );
  });

  it('reuses an existing activation watermark', async () => {
    activationTx.$executeRaw.mockResolvedValue(0);

    const producer = createProducer();

    await service.run([producer]);

    expect(producer.process).toHaveBeenCalledWith(
      producerTx,
      {
        now,
        activationWatermark,
      },
    );
  });

  it('executes producers sequentially', async () => {
    const order: string[] = [];

    const first = createProducer('first');
    const second = createProducer('second');

    first.process.mockImplementation(async () => {
      order.push('first-start');
      await Promise.resolve();
      order.push('first-end');
    });

    second.process.mockImplementation(async () => {
      order.push('second');
    });

    await service.run([first, second]);

    expect(order).toEqual([
      'first-start',
      'first-end',
      'second',
    ]);
  });

  it('uses a separate transaction for each producer', async () => {
    const first = createProducer('first');
    const second = createProducer('second');

    const secondTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ now }]),
    };

    transaction
      .mockImplementationOnce((callback) =>
        callback(producerTx),
      )
      .mockImplementationOnce((callback) =>
        callback(secondTx),
      );

    await service.run([first, second]);

    expect(transaction).toHaveBeenCalledTimes(3);

    expect(first.process).toHaveBeenCalledWith(
      producerTx,
      { now, activationWatermark },
    );

    expect(second.process).toHaveBeenCalledWith(
      secondTx,
      { now, activationWatermark },
    );
  });

  it('logs producer failures', async () => {
    const producer = createProducer('failing');

    producer.process.mockRejectedValue(
      new Error('Producer failed'),
    );

    await expect(
      service.run([producer]),
    ).resolves.toBeUndefined();

    expect(Logger.prototype.error).toHaveBeenCalledWith(
      'Reminder producer "failing" failed.',
      expect.any(String),
    );
  });

  it('continues after a producer failure', async () => {
    const first = createProducer('first');
    const second = createProducer('second');

    first.process.mockRejectedValue(
      new Error('Producer failed'),
    );

    await service.run([first, second]);

    expect(second.process).toHaveBeenCalledTimes(1);
  });

  it('stops when activation initialization fails', async () => {
    const producer = createProducer();

    activationTx.$executeRaw.mockRejectedValue(
      new Error('Activation failed'),
    );

    await expect(
      service.run([producer]),
    ).rejects.toThrow('Activation failed');

    expect(producer.process).not.toHaveBeenCalled();

    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('continues after database clock retrieval fails', async () => {
    const first = createProducer('first');
    const second = createProducer('second');

    producerTx.$queryRaw.mockRejectedValueOnce(
      new Error('Clock retrieval failed'),
    );

    await service.run([first, second]);

    expect(first.process).not.toHaveBeenCalled();

    expect(second.process).toHaveBeenCalledTimes(1);

    expect(Logger.prototype.error).toHaveBeenCalled();
  });
});