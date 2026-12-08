import {
  Prisma,
} from '../../generated/prisma/client';

export async function withEventTransactionRetry<T>(
  operation: () => Promise<T>,
): Promise<T> {
  const maximumAttempts = 3;

  for (
    let attempt = 1;
    attempt <= maximumAttempts;
    attempt++
  ) {
    try {
      return await operation();
    } catch (error) {
      const retryable =
        error instanceof
          Prisma.PrismaClientKnownRequestError &&

        error.code === 'P2034';

      if (
        !retryable ||
        attempt === maximumAttempts
      ) {
        throw error;
      }

      await new Promise<void>(resolve => {
        setTimeout(
          resolve,
          attempt * 25,
        );
      });
    }
  }

  throw new Error(
    'Event transaction retry limit exceeded.',
  );
}