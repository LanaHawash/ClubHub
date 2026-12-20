import test from 'node:test'
import assert from 'node:assert/strict'

import {
  groupActivityEvents,
} from '../src/utils/studentActivityCalendar.ts'

import type {
  StudentEventActivityItem,

} from '../src/api/studentEventActivity.types.ts'

function createActivity(
  index: number,
): StudentEventActivityItem {
  return {
    event: {
      id: `event-${index}`,
      title: `Test event ${index}`,
      category: 'WORKSHOP',
      status: 'PUBLISHED',
      revision: 1,
      deliveryMode: null,
      issuesCertificate: false,
      cancelledAt: null,
      effectiveEndAt: null,
      startsAt: null,
      endsAt: null,
      startDate: '2026-12-20',
      endDate: '2026-12-20',

      primaryClub: {
        id: 'club-1',
        name: 'Test Club',
      },
    },

    registration: {
      id: `registration-${index}`,
      generation: 1,
      status: 'CONFIRMED',
      participationType: 'ATTENDEE',
      registeredRevision: 1,
      registeredAt: '2026-12-01T10:00:00Z',
      confirmedAt: '2026-12-01T10:00:00Z',
      cancelledAt: null,
      endReason: null,
    },

    attendance: {
      state: 'NOT_APPLICABLE',
      finalized: false,
      generation: null,
      eventRevision: null,
      participationType: null,
      markedAt: null,
    },

    certificate: null,
    history: [],
    withdrawals: [],
    historicalEvents: [],
  }
}

test('multi-day events include both boundaries across months without duplicate entries', () => {
  const item = createActivity(1)
  item.event.startDate = '2024-02-28'
  item.event.endDate = '2024-03-02'
  for (const [month, days] of [['2024-02', ['28', '29']], ['2024-03', ['01', '02']]] as const) {
    const entries = groupActivityEvents([item, item], month)
    assert.deepEqual([...entries.keys()], days.map(day => month + '-' + day))
    for (const list of entries.values()) assert.equal(list.length, 1)
  }
})

test('Hebron local date and finalized presence determine eligibility without issuance', () => {
  const item = createActivity(2)
  item.event.startsAt = '2024-01-31T23:00:00Z'
  item.event.endsAt = '2024-02-01T02:00:00Z'
  item.event.issuesCertificate = true
  item.attendance.state = 'PRESENT'
  const entry = () => groupActivityEvents([item], '2024-02').get('2024-02-01')![0]
  assert.equal(entry().certificateEligible, false)
  item.attendance.finalized = true
  assert.equal(entry().certificateEligible, true)
  item.attendance.state = 'ABSENT'
  assert.equal(entry().certificateEligible, false)
  item.attendance.state = 'PRESENT'
  item.registration.status = 'CANCELLED'
  assert.equal(entry().inactive, true)
  assert.equal(entry().certificateEligible, false)
})
