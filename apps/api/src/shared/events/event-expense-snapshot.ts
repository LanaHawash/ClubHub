import {
  createHash,
} from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import type {
  Prisma,
} from '../../generated/prisma/client';

export function validateExpenseSnapshot(
  value: unknown,
): string {
  if (
    typeof value !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value)
  ) {
    throw new BadRequestException(
      'A valid expense snapshot is required.',
    );
  }

  return value;
}

export async function getEventExpenseSnapshot(
  tx: Prisma.TransactionClient,

  eventId: string,
): Promise<string> {
  const expenses =
    await tx.eventExpense.findMany({
      where: {
        eventId,

        removedAt: null,
      },

      select: {
        id: true,

        label: true,

        amount: true,

        currency: true,

        updatedAt: true,
      },

      orderBy: {
        id: 'asc',
      },
    });

  const snapshot = expenses.map(
    expense => ({
      id: expense.id,

      label: expense.label,

      amount:
        expense.amount.toFixed(2),

      currency:
        expense.currency,

      updatedAt:
        expense.updatedAt.toISOString(),
    }),
  );

  return createHash('sha256')
    .update(
      JSON.stringify([
        eventId,

        snapshot,
      ]),
    )
    .digest('hex');
}

export async function assertEventExpenseSnapshot(
  tx: Prisma.TransactionClient,

  eventId: string,

  expectedSnapshot: string,
): Promise<void> {
  validateExpenseSnapshot(
    expectedSnapshot,
  );

  const currentSnapshot =
    await getEventExpenseSnapshot(
      tx,

      eventId,
    );

  if (
    currentSnapshot !== expectedSnapshot
  ) {
    throw new ConflictException({
      code: 'EXPENSE_SNAPSHOT_CHANGED',

      message:
        'The expense list changed. Review the latest expenses before trying again.',
    });
  }
}
