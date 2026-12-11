import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  studentEventPeriod,
  filterStudentEvents,
  getStudentEventStats,
  studentEventStatusLabel,
  eventWithdrawalLabel,
  eventEndReasonLabel,
  formatStudentEventDate,
} from '../src/utils/studentEventPresentation.js'

import type {
  EventRegistration,
  EventWithdrawalStatus,
} from '../src/api/eventRegistrations.types.js'

const now = Date.parse('2026-12-11T10:00:00Z')

function registration(
  overrides: Partial<EventRegistration> = {},
): EventRegistration {
  return {
    id: 'registration-1',
    eventId: 'event-1',
    generation: 1,
    participationType: 'ATTENDEE',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
    tier: 'NON_MEMBER',
    amountDue: '0.00',
    currency: 'ILS',
    registeredRevision: 1,
    registeredAt: '2026-12-01T10:00:00Z',
    confirmedAt: '2026-12-01T10:00:00Z',
    cancelledAt: null,
    paymentDeadlineAt: null,
    endReason: null,

    event: {
      id: 'event-1',
      title: 'Test Workshop',
      status: 'PUBLISHED',
      startsAt: '2026-12-20T10:00:00Z',
      endsAt: '2026-12-20T12:00:00Z',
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
    canPay: false,
    canRequestWithdrawal: false,
    canRequestMaterialChangeWithdrawal: false,
    materialChangeWithdrawalDeadlineAt: null,

    ...overrides,
  }
}

describe('Student event classification', () => {
  it('recognizes upcoming confirmed events', () => {
    assert.equal(
      studentEventPeriod(registration(), now),
      'UPCOMING',
    )
  })

  it('recognizes pending registrations', () => {
    assert.equal(
      studentEventPeriod(
        registration({ status: 'PENDING_PAYMENT' }),
        now,
      ),
      'UPCOMING',
    )
  })

  it('recognizes completed events', () => {
    const reg = registration()

    reg.event.endsAt = '2026-12-10T12:00:00Z'

    assert.equal(
      studentEventPeriod(reg, now),
      'PAST',
    )
  })

  it('keeps ongoing events in the upcoming section', () => {
    const reg = registration()

    reg.event.startsAt = '2026-12-11T09:00:00Z'
    reg.event.endsAt = '2026-12-11T12:00:00Z'

    assert.equal(
      studentEventPeriod(reg, now),
      'UPCOMING',
    )
  })

  it('classifies cancelled registrations as inactive', () => {
    assert.equal(
      studentEventPeriod(
        registration({ status: 'CANCELLED' }),
        now,
      ),
      'INACTIVE',
    )
  })

  it('classifies expired registrations as inactive', () => {
    assert.equal(
      studentEventPeriod(
        registration({ status: 'EXPIRED' }),
        now,
      ),
      'INACTIVE',
    )
  })

  it('classifies cancelled events as inactive', () => {
    const reg = registration()

    reg.event.status = 'CANCELLED'

    assert.equal(
      studentEventPeriod(reg, now),
      'INACTIVE',
    )
  })

  it('includes confirmed organizers', () => {
    assert.equal(
      studentEventPeriod(
        registration({
          participationType: 'ORGANIZER',
        }),
        now,
      ),
      'UPCOMING',
    )
  })
})

describe('Student event filtering', () => {
  const upcoming = registration({
    id: 'upcoming',
  })

  const cancelled = registration({
    id: 'cancelled',
    status: 'CANCELLED',
  })

  const expired = registration({
    id: 'expired',
    status: 'EXPIRED',
  })

  const past = registration({
    id: 'past',
  })

  past.event.startsAt = '2026-12-01T10:00:00Z'
  past.event.endsAt = '2026-12-01T12:00:00Z'

  const records = [
    upcoming,
    cancelled,
    expired,
    past,
  ]

  it('filters upcoming registrations', () => {
    assert.deepEqual(
      filterStudentEvents(records, 'UPCOMING', now)
        .map(item => item.id),
      ['upcoming'],
    )
  })

  it('filters past registrations', () => {
    assert.deepEqual(
      filterStudentEvents(records, 'PAST', now)
        .map(item => item.id),
      ['past'],
    )
  })

  it('filters inactive registrations', () => {
    assert.equal(
      filterStudentEvents(records, 'INACTIVE', now)
        .length,
      2,
    )
  })

  it('preserves all registration records', () => {
    assert.equal(
      filterStudentEvents(records, 'ALL', now)
        .length,
      4,
    )
  })

  it('handles empty registrations', () => {
    assert.deepEqual(
      filterStudentEvents([], 'ALL', now),
      [],
    )
  })

  it('sorts upcoming events chronologically', () => {
    const first = registration({ id: 'first' })
    const second = registration({ id: 'second' })

    first.event.startsAt = '2026-12-15T10:00:00Z'
    second.event.startsAt = '2026-12-25T10:00:00Z'

    assert.deepEqual(
      filterStudentEvents(
        [second, first],
        'UPCOMING',
        now,
      ).map(item => item.id),
      ['first', 'second'],
    )
  })
})

describe('Dashboard event statistics', () => {
  it('counts confirmed attendees and organizers', () => {
    const result = getStudentEventStats([
      registration(),
      registration({
        id: 'organizer',
        participationType: 'ORGANIZER',
      }),
    ], now)

    assert.equal(result.upcoming, 2)
    assert.equal(result.organizers, 1)
  })

  it('counts pending payments separately', () => {
    const result = getStudentEventStats([
      registration(),
      registration({
        id: 'pending',
        status: 'PENDING_PAYMENT',
      }),
    ], now)

    assert.equal(result.upcoming, 1)
    assert.equal(result.pending, 1)
  })

  it('excludes cancelled and expired participation', () => {
    const result = getStudentEventStats([
      registration({ status: 'CANCELLED' }),
      registration({ status: 'EXPIRED' }),
    ], now)

    assert.equal(result.upcoming, 0)
  })

  it('handles students without events', () => {
    assert.deepEqual(
      getStudentEventStats([], now),
      {
        upcoming: 0,
        pending: 0,
        organizers: 0,
      },
    )
  })
})

describe('Student registration labels', () => {
  it('distinguishes attendees from organizers', () => {
    assert.equal(
      studentEventStatusLabel(registration()),
      'Attendee confirmed',
    )

    assert.equal(
      studentEventStatusLabel(
        registration({
          participationType: 'ORGANIZER',
        }),
      ),
      'Organizer confirmed',
    )
  })

  it('recognizes pending payment', () => {
    assert.equal(
      studentEventStatusLabel(
        registration({ status: 'PENDING_PAYMENT' }),
      ),
      'Pending payment',
    )
  })

  it('explains capacity cancellation', () => {
    assert.equal(
      eventEndReasonLabel('CAPACITY_FILLED'),
      'All attendee seats were filled.',
    )
  })

  it('explains material-change withdrawal', () => {
    assert.equal(
      eventEndReasonLabel('MATERIAL_CHANGE_WITHDRAWAL'),
      'Withdrawal following an approved event change.',
    )
  })

  it('handles missing cancellation reasons', () => {
    assert.equal(eventEndReasonLabel(null), null)
  })
})

describe('Withdrawal presentation', () => {
  const cases: [EventWithdrawalStatus, string][] = [
    ['REQUESTED', 'Awaiting organizer decision'],
    ['APPROVED', 'Approved — awaiting refund'],
    ['DECLINED', 'Withdrawal declined'],
    ['EXPIRED', 'Withdrawal expired'],
    ['COMPLETED', 'Withdrawal completed'],
    ['SUPERSEDED', 'Replaced by another withdrawal'],
  ]

  for (const [status, label] of cases) {
    it(`formats ${status}`, () => {
      assert.equal(
        eventWithdrawalLabel(status),
        label,
      )
    })
  }
})

describe('Student event dates', () => {
  it('handles missing dates', () => {
    assert.equal(
      formatStudentEventDate(null),
      'To be announced',
    )
  })

  it('handles invalid dates', () => {
    assert.equal(
      formatStudentEventDate('invalid'),
      'Date unavailable',
    )
  })

  it('formats dates using Palestine time', () => {
    assert.match(
      formatStudentEventDate('2026-12-11T10:00:00Z'),
      /12:00/,
    )
  })
})