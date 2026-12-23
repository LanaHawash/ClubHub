import { Prisma } from '../../generated/prisma/client';

import {
  getOrCreateReminderActivation,
  REMINDER_ACTIVATION_KEY,
} from './reminder-activation';

describe('Reminder activation', () => {
  const activatedAt = new Date(
    '2026-12-23T00:00:00.000Z',
  );

  function createTransactionMock() {
    const executeRaw = jest
      .fn()
      .mockResolvedValue(1);

    const findUniqueOrThrow = jest
      .fn()
      .mockResolvedValue({
        activatedAt,
      });

    const tx = {
      $executeRaw: executeRaw,
      reminderActivation: {
        findUniqueOrThrow,
      },
    } as unknown as Prisma.TransactionClient;

    return {
      tx,
      executeRaw,
      findUniqueOrThrow,
    };
  }

  it('initializes and returns the activation timestamp', async () => {
    const {
      tx,
      executeRaw,
      findUniqueOrThrow,
    } = createTransactionMock();

    await expect(
      getOrCreateReminderActivation(tx),
    ).resolves.toEqual(activatedAt);

    expect(executeRaw).toHaveBeenCalledTimes(1);

    expect(
      findUniqueOrThrow,
    ).toHaveBeenCalledWith({
      where: {
        key: REMINDER_ACTIVATION_KEY,
      },
      select: {
        activatedAt: true,
      },
    });
  });

  it('returns the existing timestamp when activation already exists', async () => {
    const {
      tx,
      executeRaw,
    } = createTransactionMock();

    executeRaw.mockResolvedValue(0);

    await expect(
      getOrCreateReminderActivation(tx),
    ).resolves.toEqual(activatedAt);
  });

  it('uses the same activation key across repeated calls', async () => {
    const {
      tx,
      findUniqueOrThrow,
    } = createTransactionMock();

    const first =
      await getOrCreateReminderActivation(tx);

    const second =
      await getOrCreateReminderActivation(tx);

    expect(first).toEqual(second);

    expect(
      findUniqueOrThrow,
    ).toHaveBeenCalledTimes(2);

    expect(
      findUniqueOrThrow,
    ).toHaveBeenNthCalledWith(2, {
      where: {
        key: REMINDER_ACTIVATION_KEY,
      },
      select: {
        activatedAt: true,
      },
    });
  });

  it('propagates activation initialization failures', async () => {
    const {
      tx,
      executeRaw,
      findUniqueOrThrow,
    } = createTransactionMock();

    executeRaw.mockRejectedValue(
      new Error('Database unavailable'),
    );

    await expect(
      getOrCreateReminderActivation(tx),
    ).rejects.toThrow('Database unavailable');

    expect(
      findUniqueOrThrow,
    ).not.toHaveBeenCalled();
  });

  it('propagates activation retrieval failures', async () => {
    const {
      tx,
      findUniqueOrThrow,
    } = createTransactionMock();

    findUniqueOrThrow.mockRejectedValue(
      new Error('Activation retrieval failed'),
    );

    await expect(
      getOrCreateReminderActivation(tx),
    ).rejects.toThrow(
      'Activation retrieval failed',
    );
  });
});