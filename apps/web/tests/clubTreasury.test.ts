import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { ClubFinancesResponse } from '../src/api/clubFinances.types.ts'
import { yearResult } from '../src/utils/clubAdminFormat.ts'

const report = (year: number, balance: string, treasury: string) => ({
  reportingPeriod: { year, currentYear: 2027 },
  balance: { amount: balance },
  treasury: { amount: treasury },
}) as ClubFinancesResponse

test('a year that only spent is paid from what earlier years left', () => {
  assert.deepEqual(yearResult(report(2027, '-150.00', '1850.00')),
    { leftLabel: '2027 so far', leftNote: 'ILS, paid from the treasury' })
})

test('an earlier year reads as finished', () => {
  assert.deepEqual(yearResult(report(2026, '2000.00', '1850.00')),
    { leftLabel: '2026 result', leftNote: 'ILS kept that year' })
})

test('nothing is said to be paid from an empty treasury', () => {
  assert.equal(yearResult(report(2027, '-150.00', '-150.00')).leftNote, 'ILS, more spent than came in')
})
