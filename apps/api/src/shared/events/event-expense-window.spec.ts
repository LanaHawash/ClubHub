import { BadRequestException, ConflictException } from '@nestjs/common';
import { assertEventExpenseWindowOpen, evaluateEventExpenseWindow } from './event-expense-window';
import { normalizeEventExpenseLabel, parseEventExpenseAmount } from './event-expense-validation';

describe('Sprint 9G expense rules', () => {
  const conclusionAt = new Date('2025-04-10T22:00:00.000Z');
  const closesAt = new Date('2025-04-17T22:00:00.000Z');
  const event = { status: 'PUBLISHED', conclusionAt, cancelledAt: null, expensesFiledAt: null };

  it.each([
    [-1, 'NOT_OPEN'],
    [0, 'OPEN'],
    [168 * 3_600_000 - 1, 'OPEN'],
    [168 * 3_600_000, 'CLOSED'],
    [168 * 3_600_000 + 1, 'CLOSED'],
  ] as const)('uses the exact elapsed-hour window at offset %d', (offset, state) => {
    const window = evaluateEventExpenseWindow(event, new Date(conclusionAt.getTime() + offset));
    expect(window).toMatchObject({
      state, opensAt: conclusionAt, closesAt,
      canManageExpenses: state === 'OPEN', canFileExpenses: state === 'OPEN',
    });
    if (state === 'OPEN') expect(() => assertEventExpenseWindowOpen(window)).not.toThrow();
    else expect(() => assertEventExpenseWindowOpen(window)).toThrow(ConflictException);
  });

  it('keeps the window at 168 elapsed hours across the Hebron spring clock change', () => {
    const localHour = new Intl.DateTimeFormat('en', {
      timeZone: 'Asia/Hebron', hour: '2-digit', hourCycle: 'h23',
    });
    const window = evaluateEventExpenseWindow(event, conclusionAt);
    expect(localHour.format(conclusionAt)).toBe('00');
    expect(localHour.format(window.closesAt!)).toBe('01');
    expect(window.closesAt!.getTime() - conclusionAt.getTime()).toBe(168 * 3_600_000);
  });

  it('keeps filing evidence and gives a cancelled event no new window', () => {
    const cancellation = { ...event, status: 'CANCELLED', cancelledAt: new Date(conclusionAt.getTime() - 1) };
    expect(evaluateEventExpenseWindow(cancellation, conclusionAt)).toMatchObject({
      state: 'UNAVAILABLE', opensAt: null, closesAt: null, canManageExpenses: false,
    });
    expect(evaluateEventExpenseWindow({ ...cancellation, expensesFiledAt: conclusionAt }, closesAt)).toMatchObject({
      state: 'FILED', filedAt: conclusionAt, canManageExpenses: false, canFileExpenses: false,
    });
  });

  it.each(['0', '0.00', '-1.00', '0.001', 2.5, '1e2', '100000000.00', null])(
    'rejects invalid expense amount %p',
    amount => expect(() => parseEventExpenseAmount(amount)).toThrow(BadRequestException),
  );

  it('accepts exact decimals and trims valid labels', () => {
    expect(parseEventExpenseAmount('0.01').toFixed(2)).toBe('0.01');
    expect(parseEventExpenseAmount('99999999.99').toFixed(2)).toBe('99999999.99');
    expect(normalizeEventExpenseLabel('   Room hire   ')).toBe('Room hire');
    for (const label of ['', '   ', 'x'.repeat(256), null]) {
      expect(() => normalizeEventExpenseLabel(label)).toThrow(BadRequestException);
    }
  });
});
