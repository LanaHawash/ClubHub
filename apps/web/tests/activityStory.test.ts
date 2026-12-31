import assert from 'node:assert/strict'
import test from 'node:test'

import type { StudentEventActivityItem } from '../src/api/studentEventActivity.types.ts'
import { activityStory } from '../src/utils/activityStory.ts'
import { activityDayKind, isActiveActivity } from '../src/utils/studentActivityCalendar.ts'

type Changes = { [K in keyof StudentEventActivityItem]?: Partial<StudentEventActivityItem[K]> }

const now = Date.parse('2026-12-31T10:00:00Z')

function activity(day: string, changes: Changes = {}): StudentEventActivityItem {
  const item = {
    event: {
      id: 'e', title: 'Event', category: 'WORKSHOP', status: 'PUBLISHED', revision: 1, deliveryMode: 'IN_PERSON',
      issuesCertificate: true, cancelledAt: null, effectiveEndAt: `${day}T12:00:00Z`, startsAt: `${day}T10:00:00Z`,
      endsAt: `${day}T12:00:00Z`, startDate: null, endDate: null, primaryClub: { id: 'c', name: 'Club' },
      ...changes.event,
    },
    registration: { id: 'r', generation: 1, status: 'CONFIRMED', participationType: 'ATTENDEE', endReason: null, ...changes.registration },
    attendance: { state: 'NOT_RECORDED', ...changes.attendance },
    certificate: changes.certificate ?? null,
    history: [
      { generation: 1, kind: 'CONFIRMED', participationType: 'ATTENDEE', occurredAt: '2026-12-01T10:00:00Z', endReason: null },
      { generation: 1, kind: 'CREATED', participationType: 'ATTENDEE', occurredAt: '2026-12-01T10:00:00Z', endReason: null },
    ],
    withdrawals: [],
    eventRevisions: [],
  }
  return item as unknown as StudentEventActivityItem
}

test('days are marked by what happened', () => {
  assert.equal(activityDayKind(activity('2027-01-20'), now), 'upcoming')
  assert.equal(activityDayKind(activity('2027-01-20', { registration: { status: 'PENDING_PAYMENT' } }), now), 'payment')
  assert.equal(activityDayKind(activity('2026-12-10', { attendance: { state: 'ABSENT' } as never }), now), 'missed')
  assert.equal(activityDayKind(activity('2026-12-10', { certificate: { id: 'x' } as never, attendance: { state: 'PRESENT' } as never }), now), 'earned')
})

test('cancelled places are not on the calendar', () => {
  assert.equal(isActiveActivity(activity('2027-01-20')), true)
  assert.equal(isActiveActivity(activity('2027-01-20', { registration: { status: 'CANCELLED' } })), false)
})

test('the story starts with signing up, even when it was confirmed at once', () => {
  const [first, second] = activityStory(activity('2027-01-20'), 'none')
  assert.deepEqual([first.title, second.title], ['You signed up', 'Your place was confirmed'])
})
