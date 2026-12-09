import {
  ConflictException,
} from '@nestjs/common';

export const EVENT_EXPENSE_WINDOW_HOURS = 168;

const EVENT_EXPENSE_WINDOW_MS =
  EVENT_EXPENSE_WINDOW_HOURS *
  60 *
  60 *
  1000;

export type EventExpenseWindowState =
  | 'UNAVAILABLE'
  | 'NOT_OPEN'
  | 'OPEN'
  | 'FILED'
  | 'CLOSED';

export interface EventExpenseWindowInput {
  status: string;

  cancelledAt: Date | null;

  expensesFiledAt: Date | null;

  conclusionAt: Date | null;
}

export interface EventExpenseWindow {
  state: EventExpenseWindowState;

  opensAt: Date | null;

  closesAt: Date | null;

  filedAt: Date | null;

  canManageExpenses: boolean;

  canFileExpenses: boolean;
}

export function evaluateEventExpenseWindow(
  event: EventExpenseWindowInput,

  now: Date,
): EventExpenseWindow {
  const opensAt =
    event.conclusionAt;

  const closesAt =
    opensAt
      ? new Date(
          opensAt.getTime() +
            EVENT_EXPENSE_WINDOW_MS,
        )
      : null;

  const base = {
    opensAt,

    closesAt,

    filedAt:
      event.expensesFiledAt,

    canManageExpenses: false,

    canFileExpenses: false,
  };

  /*
   * Preserve existing filing evidence.
   */
  if (event.expensesFiledAt) {
    return {
      ...base,

      state: 'FILED',
    };
  }

  /*
   * Cancelled and unpublished events do not
   * receive a new expense management window.
   */
  if (
    event.status !== 'PUBLISHED' ||

    event.cancelledAt ||

    !opensAt ||

    !closesAt
  ) {
    return {
      ...base,

      state: 'UNAVAILABLE',

      opensAt: null,

      closesAt: null,
    };
  }

  if (now < opensAt) {
    return {
      ...base,

      state: 'NOT_OPEN',
    };
  }

  /*
   * The closing boundary is exclusive.
   */
  if (now >= closesAt) {
    return {
      ...base,

      state: 'CLOSED',
    };
  }

  return {
    ...base,

    state: 'OPEN',

    canManageExpenses: true,

    canFileExpenses: true,
  };
}

export function assertEventExpenseWindowOpen(
  window: EventExpenseWindow,
): void {
  if (window.state === 'OPEN') {
    return;
  }

  throw new ConflictException({
    code: 'EXPENSE_WINDOW_CLOSED',

    message:
      window.state === 'FILED'
        ? 'Event expenses have already been filed.'
        : window.state === 'NOT_OPEN'
          ? 'Expenses cannot be managed before event conclusion.'
          : window.state === 'CLOSED'
            ? 'The seven-day expense window has ended.'
            : 'Expense management is unavailable for this event.',
  });
}