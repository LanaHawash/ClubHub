import {
  BadRequestException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

const MAX_EXPENSE_AMOUNT =
  new Prisma.Decimal('99999999.99');

const EXPENSE_AMOUNT_PATTERN =
  /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/;

export function normalizeEventExpenseLabel(
  value: unknown,
): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(
      'Expense label must be a string.',
    );
  }

  const label =
    value.trim();

  if (
    label.length === 0 ||

    label.length > 255
  ) {
    throw new BadRequestException(
      'Expense label must contain between 1 and 255 characters.',
    );
  }

  return label;
}

export function parseEventExpenseAmount(
  value: unknown,
): Prisma.Decimal {
  if (
    typeof value !== 'string' ||

    !EXPENSE_AMOUNT_PATTERN.test(value)
  ) {
    throw new BadRequestException(
      'Expense amount must be a decimal string with at most two decimal places.',
    );
  }

  const amount =
    new Prisma.Decimal(value);

  if (
    !amount.isFinite() ||

    amount.lessThanOrEqualTo(0) ||

    amount.greaterThan(
      MAX_EXPENSE_AMOUNT,
    )
  ) {
    throw new BadRequestException(
      'Expense amount must be positive and no greater than 99999999.99 ILS.',
    );
  }

  return amount;
}