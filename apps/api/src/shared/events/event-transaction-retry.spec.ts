import { Prisma } from '../../generated/prisma/client';

import {
  withEventTransactionRetry,
} from './event-transaction-retry';

describe('Event transaction retry', () => {
  function transactionConflict() {
    return new Prisma.PrismaClientKnownRequestError(
      'Transaction write conflict or deadlock',
      {
        code: 'P2034',
        clientVersion: '7.10.0',
      },
    );
  }

  it('returns a successful result without retrying', async () => {
    const operation = jest
      .fn<Promise<string>, []>()
      .mockResolvedValue('SUCCESS');

    await expect(
      withEventTransactionRetry(operation),
    ).resolves.toBe('SUCCESS');

    expect(operation)
      .toHaveBeenCalledTimes(1);
  });

  it('retries a transaction conflict and returns the successful result', async () => {
    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(
        transactionConflict(),
      )
      .mockResolvedValueOnce('SUCCESS');

    await expect(
      withEventTransactionRetry(operation),
    ).resolves.toBe('SUCCESS');

    expect(operation)
      .toHaveBeenCalledTimes(2);
  });

  it('permits success on the third and final attempt', async () => {
    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(
        transactionConflict(),
      )
      .mockRejectedValueOnce(
        transactionConflict(),
      )
      .mockResolvedValueOnce('SUCCESS');

    await expect(
      withEventTransactionRetry(operation),
    ).resolves.toBe('SUCCESS');

    expect(operation)
      .toHaveBeenCalledTimes(3);
  });

  it('stops after three consecutive transaction conflicts', async () => {
    const error = transactionConflict();

    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValue(error);

    await expect(
      withEventTransactionRetry(operation),
    ).rejects.toBe(error);

    expect(operation)
      .toHaveBeenCalledTimes(3);
  });

  it('does not retry ordinary application errors', async () => {
    const error =
      new Error('Application failure');

    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValue(error);

    await expect(
      withEventTransactionRetry(operation),
    ).rejects.toBe(error);

    expect(operation)
      .toHaveBeenCalledTimes(1);
  });

  it('does not retry a Prisma unique constraint violation', async () => {
    const error =
      new Prisma.PrismaClientKnownRequestError(
        'Unique constraint violation',
        {
          code: 'P2002',
          clientVersion: '7.10.0',
        },
      );

    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValue(error);

    await expect(
      withEventTransactionRetry(operation),
    ).rejects.toBe(error);

    expect(operation)
      .toHaveBeenCalledTimes(1);
  });

  it('does not retry a non-retryable error after a transaction conflict', async () => {
    const error =
      new Error('Non-retryable failure');

    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(
        transactionConflict(),
      )
      .mockRejectedValueOnce(error);

    await expect(
      withEventTransactionRetry(operation),
    ).rejects.toBe(error);

    expect(operation)
      .toHaveBeenCalledTimes(2);
  });
});