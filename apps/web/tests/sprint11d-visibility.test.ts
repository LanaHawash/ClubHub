import test from 'node:test'
import assert from 'node:assert/strict'
import { isVisibleStudentPayment } from '../src/utils/studentPaymentVisibility.ts'
import {
  hasPendingEventObligation,
  isVisibleEventPayment,
} from '../src/utils/eventStudentPaymentVisibility.ts'

for (const [name, status, payment, attempt, expected] of [
  ['cash', 'PENDING_PAYMENT', 'AWAITING_CASH', null, true],
  ['method not selected', 'PENDING_PAYMENT', null, null, true],
  ['online retry', 'PENDING_PAYMENT', 'FAILED', 'FAILED', true],
  ['processing', 'PAYMENT_PROCESSING', 'PROCESSING', 'INITIATED', true],
  ['paid', 'PAID', 'CONFIRMED', 'SUCCEEDED', true],
  ['expired without transfer', 'EXPIRED', 'FAILED', 'FAILED', false],
  ['cancelled without transfer', 'CANCELED', 'EXPIRED', 'EXPIRED', false],
  ['expired without payment', 'EXPIRED', null, null, false],
  ['captured then expired', 'EXPIRED', 'CONFIRMED', 'SUCCEEDED', true],
  [
    'late capture',
    'EXPIRED',
    'REFUND_REQUIRED',
    'LATE_SUCCESS_REFUND_REQUIRED',
    true,
  ],
  ['refund completed', 'CANCELED', 'REFUNDED', 'REFUNDED', true],
  ['unresolved outcome', 'EXPIRED', 'FAILED', 'UNKNOWN', true],
  ['older success evidence', 'EXPIRED', 'CONFIRMED', 'FAILED', true],
] as const) {
  for (const kind of ['ORDINARY', 'BOARD_ONBOARDING']) {
    test(kind + ' ' + name, () => {
      const item = Object.freeze({
        kind,
        status,
        payment: payment
          ? {
              status: payment,
              latestAttempt: attempt ? { status: attempt } : null,
            }
          : null,
      })
      assert.equal(
        isVisibleStudentPayment(
          item as Parameters<typeof isVisibleStudentPayment>[0],
        ),
        expected,
      )
    })
  }
}
for (const [name, status, attempts, refund, expected] of [
  ['unpaid failure', 'FAILED', ['FAILED'], null, false],
  ['expiration', 'EXPIRED', ['EXPIRED'], null, false],
  ['cash without capture', 'AWAITING_CASH', [], null, false],
  ['processing', 'PROCESSING', ['PROCESSING'], null, true],
  ['successful payment', 'CONFIRMED', ['SUCCEEDED'], null, true],
  [
    'older capture followed by failure',
    'FAILED',
    ['SUCCEEDED', 'FAILED'],
    null,
    true,
  ],
  ['reconciliation', 'FAILED', ['UNKNOWN'], null, true],
  [
    'late capture after cancellation',
    'EXPIRED',
    ['LATE_SUCCESS_REFUND_REQUIRED'],
    null,
    true,
  ],
  ['refund required', 'REFUND_REQUIRED', [], 'REQUIRED', true],
  ['cash refund', 'REFUNDED', [], 'COMPLETED', true],
  ['online refund', 'REFUNDED', ['REFUNDED'], 'COMPLETED', true],
  ['refund processing', 'CONFIRMED', [], 'PROCESSING', true],
  ['refund exception', 'CONFIRMED', [], 'FAILED', true],
] as const) {
  test('event evidence ' + name, () => {
    const item = {
      status,
      attempts: attempts.map((status) => ({ status })),
      refund: refund ? { status: refund } : null,
    }
    const before = structuredClone(item)
    assert.equal(
      isVisibleEventPayment(
        item as Parameters<typeof isVisibleEventPayment>[0],
      ),
      expected,
    )
    assert.deepEqual(item, before)
  })
}
for (const [status, participationType, amountDue, visible] of [
  ['PENDING_PAYMENT', 'ATTENDEE', '20', true],
  ['EXPIRED', 'ATTENDEE', '20', false],
  ['CANCELLED', 'ATTENDEE', '20', false],
  ['CONFIRMED', 'ATTENDEE', '0', false],
  ['CONFIRMED', 'ORGANIZER', '0', false],
] as const) {
  test('event obligation ' + status + ' ' + participationType, () => {
    assert.equal(
      hasPendingEventObligation({
        status,
        participationType,
        amountDue,
      } as Parameters<typeof hasPendingEventObligation>[0]),
      visible,
    )
  })
}
