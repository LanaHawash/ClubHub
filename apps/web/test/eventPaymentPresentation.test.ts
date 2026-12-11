import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  resolveEventPaymentView,
  isUnresolvedEventAttempt,
} from '../src/utils/eventPaymentPresentation.js'

import type {
  EventRegistration,
} from '../src/api/eventRegistrations.types.js'

import type {
  EventPaymentHistory,
  EventPaymentHistoryItem,
  PaymentAttemptStatus,
} from '../src/api/eventPayments.types.js'

function registration(
  overrides: Partial<EventRegistration> = {},
): EventRegistration {
  return {
    id: 'registration-1',
    eventId: 'event-1',
    generation: 1,
    participationType: 'ATTENDEE',
    status: 'PENDING_PAYMENT',
    paymentStatus: 'PENDING',
    tier: 'NON_MEMBER',
    amountDue: '40.00',
    currency: 'ILS',
    registeredRevision: 1,
    registeredAt: '2026-12-01T10:00:00Z',
    confirmedAt: null,
    cancelledAt: null,
    paymentDeadlineAt: '2026-12-30T10:00:00Z',
    endReason: null,
    event: {
      id: 'event-1',
      title: 'Test Workshop',
      status: 'PUBLISHED',
      startsAt: '2026-12-31T10:00:00Z',
      endsAt: '2026-12-31T12:00:00Z',
      deliveryMode: null,
      imageUrl: null,
      club: {
        id: 'club-1',
        name: 'Engineering Club',
        logoUrl: null,
      },
    },
    withdrawalSummary: null,
    invitationAvailable: false,
    canCancel: true,
    canPay: true,
    canRequestWithdrawal: false,
    canRequestMaterialChangeWithdrawal: false,
    materialChangeWithdrawalDeadlineAt: null,
    ...overrides,
  }
}

function payment(
  overrides: Partial<EventPaymentHistoryItem> = {},
): EventPaymentHistoryItem {
  return {
    id: 'payment-1',
    registrationId: 'registration-1',
    generation: 1,
    method: 'ONLINE',
    status: 'PROCESSING',
    amount: '40.00',
    currency: 'ILS',
    createdAt: '2026-12-01T10:00:00Z',
    confirmedAt: null,
    confirmedByAccountId: null,
    attempts: [],
    refund: null,
    ...overrides,
  }
}

function history(
  reg: EventRegistration,
  payments: EventPaymentHistoryItem[] = [],
): EventPaymentHistory {
  return {
    registrationId: reg.id,
    generation: reg.generation,
    registrationStatus: reg.status,
    paymentStatus: reg.paymentStatus,
    payments,
  }
}

describe('Event payment decisions', () => {
  it('allows initial payment selection', () => {
    const reg = registration()

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'SELECT_METHOD',
    )
  })

  it('blocks payment when server disallows it', () => {
    const reg = registration({ canPay: false })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'BLOCKED',
    )
  })

  it('recognizes existing cash selection', () => {
    const reg = registration()

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [
          payment({
            method: 'IN_PERSON',
            status: 'AWAITING_CASH',
          }),
        ]),
      ),
      'AWAITING_CASH',
    )
  })

  it('does not allow duplicate online payments', () => {
    const reg = registration()

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [payment()]),
      ),
      'PROCESSING',
    )
  })

  it('permits a definitive failure retry', () => {
    const reg = registration({
      paymentStatus: 'FAILED',
    })

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [
          payment({ status: 'FAILED' }),
        ]),
      ),
      'RETRY',
    )
  })

  it('blocks failed payment retry when unavailable', () => {
    const reg = registration({
      paymentStatus: 'FAILED',
      canPay: false,
    })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'BLOCKED',
    )
  })

  it('recognizes confirmed paid registration', () => {
    const reg = registration({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      canPay: false,
    })

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [
          payment({ status: 'CONFIRMED' }),
        ]),
      ),
      'CONFIRMED',
    )
  })

  it('requires actual payment confirmation evidence', () => {
    const reg = registration({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'UNAVAILABLE',
    )
  })

  it('recognizes free registration', () => {
    const reg = registration({
      status: 'CONFIRMED',
      paymentStatus: 'NOT_REQUIRED',
      amountDue: '0.00',
      canPay: false,
    })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'NO_PAYMENT_REQUIRED',
    )
  })

  it('recognizes organizer participation', () => {
    const reg = registration({
      participationType: 'ORGANIZER',
      tier: 'ORGANIZER',
      status: 'CONFIRMED',
      paymentStatus: 'NOT_REQUIRED',
      amountDue: '0.00',
      canPay: false,
    })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'NO_PAYMENT_REQUIRED',
    )
  })

  it('recognizes expired registration', () => {
    const reg = registration({
      status: 'EXPIRED',
      paymentStatus: 'FAILED',
      canPay: false,
    })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'EXPIRED',
    )
  })

  it('recognizes capacity cancellation', () => {
    const reg = registration({
      status: 'CANCELLED',
      paymentStatus: 'FAILED',
      endReason: 'CAPACITY_FILLED',
      canPay: false,
    })

    assert.equal(
      resolveEventPaymentView(reg, history(reg)),
      'CANCELLED',
    )
  })

  it('prioritizes outstanding refunds', () => {
    const reg = registration({
      status: 'CANCELLED',
      paymentStatus: 'FAILED',
    })

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [
          payment({ status: 'REFUND_REQUIRED' }),
        ]),
      ),
      'REFUND_REQUIRED',
    )
  })

  it('blocks unresolved refunds from previous generations', () => {
    const reg = registration({ generation: 2 })

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [
          payment({
            generation: 1,
            status: 'REFUND_REQUIRED',
          }),
        ]),
      ),
      'REFUND_REQUIRED',
    )
  })

  it('recognizes completed refunds', () => {
    const reg = registration({
      status: 'CANCELLED',
      paymentStatus: 'REFUNDED',
    })

    assert.equal(
      resolveEventPaymentView(
        reg,
        history(reg, [
          payment({ status: 'REFUNDED' }),
        ]),
      ),
      'REFUNDED',
    )
  })

  it('rejects mismatched registration generations', () => {
    const reg = registration()

    assert.equal(
      resolveEventPaymentView(reg, {
        ...history(reg),
        generation: 2,
      }),
      'UNAVAILABLE',
    )
  })

  it('rejects mismatched registration identities', () => {
    const reg = registration()

    assert.equal(
      resolveEventPaymentView(reg, {
        ...history(reg),
        registrationId: 'another-registration',
      }),
      'UNAVAILABLE',
    )
  })

  it('rejects inconsistent payment snapshots', () => {
    const reg = registration()

    assert.equal(
      resolveEventPaymentView(reg, {
        ...history(reg),
        paymentStatus: 'PAID',
      }),
      'UNAVAILABLE',
    )
  })

  it('blocks actions when history is unavailable', () => {
    assert.equal(
      resolveEventPaymentView(registration(), null),
      'UNAVAILABLE',
    )
  })
})

describe('Event payment attempt safety', () => {
  const unresolved: PaymentAttemptStatus[] = [
    'INITIATED',
    'PROCESSING',
    'UNKNOWN',
    'LATE_SUCCESS_REFUND_REQUIRED',
  ]

  for (const status of unresolved) {
    it(`blocks duplicate payment during ${status}`, () => {
      assert.equal(
        isUnresolvedEventAttempt(status),
        true,
      )
    })
  }

  const resolved: PaymentAttemptStatus[] = [
    'SUCCEEDED',
    'FAILED',
    'EXPIRED',
    'REFUNDED',
  ]

  for (const status of resolved) {
    it(`recognizes resolved attempt ${status}`, () => {
      assert.equal(
        isUnresolvedEventAttempt(status),
        false,
      )
    })
  }
})