import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  isPastEvent,
  hasEventEnded,
} from '../src/utils/eventDates.ts'

const event = {
  startsAt: '2026-12-30T10:00:00.000Z',
  endsAt: '2026-12-30T12:00:00.000Z',
  startDate: '2026-12-30',
}

test('future event is upcoming', () => {
  const now = new Date('2026-12-30T09:59:59.000Z')

  assert.equal(isPastEvent(event, now), false)
  assert.equal(hasEventEnded(event, now), false)
})

test('event becomes past exactly at its start time', () => {
  const now = new Date('2026-12-30T10:00:00.000Z')

  assert.equal(isPastEvent(event, now), true)
  assert.equal(hasEventEnded(event, now), false)
})

test('ongoing event is past but has not ended', () => {
  const now = new Date('2026-12-30T11:00:00.000Z')

  assert.equal(isPastEvent(event, now), true)
  assert.equal(hasEventEnded(event, now), false)
})

test('event ends exactly at its end time', () => {
  const now = new Date('2026-12-30T12:00:00.000Z')

  assert.equal(isPastEvent(event, now), true)
  assert.equal(hasEventEnded(event, now), true)
})

test('completed event remains past', () => {
  const now = new Date('2026-12-31T10:00:00.000Z')

  assert.equal(isPastEvent(event, now), true)
  assert.equal(hasEventEnded(event, now), true)
})