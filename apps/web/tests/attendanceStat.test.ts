import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attendanceStat, canShowAttendance } from '../src/utils/attendanceStat.ts'

const event = { id: 'a', status: 'PUBLISHED', registrationDeadlineAt: null } as const
const ready = {
  loading: false,
  error: null,
  data: {
    eventId: 'a',
    summary: { totalConfirmed: 4, presentCount: 2, absentCount: 2, notRecordedCount: 0 },
  },
}

test('uses the full confirmed summary after refresh, including genuine zero', () => {
  const zero = { ...ready, data: { eventId: 'a', summary: {
    totalConfirmed: 4, presentCount: 0, absentCount: 0, notRecordedCount: 4,
  } } }
  assert.equal(attendanceStat(event, true, true, zero).value, 0)
  assert.deepEqual(attendanceStat(event, true, true, ready), {
    label: 'Attended', value: 2, hint: 'of 4 listed',
  })
})

test('missing, loading and failed resources never report zero or previous counts', () => {
  for (const state of [{ data: null }, { loading: true }, { error: 'failed' }]) {
    const stat = attendanceStat(event, true, true, { ...ready, ...state })
    assert.equal(stat.value, '—')
    assert.match(stat.hint, /loading|unavailable/i)
  }
})

test('switching events rejects the previous roster', () => {
  assert.equal(attendanceStat({ ...event, id: 'b' }, true, true, ready).value, '—')
})

test('ineligible events disable attendance', () => {
  assert.equal(canShowAttendance(null), false)
  assert.equal(canShowAttendance({ ...event, registrationOpen: false } as Parameters<typeof canShowAttendance>[0]), false)
  assert.equal(attendanceStat(event, true, false, ready).hint, 'Not applicable')
})

test('upcoming and cancelled events keep their original cards', () => {
  assert.deepEqual(attendanceStat(event, false, true, ready), {
    label: 'Deadline', value: '—', hint: 'Registration closes',
  })
  assert.deepEqual(attendanceStat({ ...event, status: 'CANCELLED' }, true, false, ready), {
    label: 'Registration', value: 'Closed', hint: 'Event cancelled',
  })
})
