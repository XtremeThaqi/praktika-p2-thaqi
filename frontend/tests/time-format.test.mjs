import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDate, formatTime, formatWhen, formatWhenInSentence, SOFRA_TIME_ZONE } from '../src/lib/time-format.ts'

const now = new Date('2026-12-06T14:21:00Z') // 15:21 in Belgrade

test('times use the 24-hour clock in Europe/Belgrade by default', () => {
  assert.equal(SOFRA_TIME_ZONE, 'Europe/Belgrade')
  assert.equal(formatTime('2026-12-06T14:21:00Z'), '15:21')
  assert.equal(formatTime('2026-12-06T23:05:00Z'), '00:05')
  assert.equal(formatTime('2026-07-06T13:21:00Z'), '15:21', 'Summer time is applied.')
  assert.equal(formatTime('2026-12-06T14:21:00Z', 'Not/AZone'), '15:21', 'An unknown zone falls back to Belgrade.')
  assert.doesNotMatch(formatTime('2026-12-06T20:00:00Z'), /am|pm/i)
})

test('today shows the time alone, tomorrow says so, other days get a short date', () => {
  assert.equal(formatWhen('2026-12-06T14:21:00Z', 'Europe/Belgrade', now), '15:21')
  assert.equal(formatWhen('2026-12-06T22:59:00Z', 'Europe/Belgrade', now), '23:59')
  assert.equal(formatWhen('2026-12-06T23:30:00Z', 'Europe/Belgrade', now), 'Tomorrow 00:30', 'Local midnight, not UTC midnight, starts tomorrow.')
  assert.equal(formatWhen('2026-12-07T09:30:00Z', 'Europe/Belgrade', now), 'Tomorrow 10:30')
  assert.equal(formatWhen('2026-12-05T17:00:00Z', 'Europe/Belgrade', now), '5 Dec, 18:00')
  assert.equal(formatWhen('2026-12-09T09:30:00Z', 'Europe/Belgrade', now), '9 Dec, 10:30')
  assert.equal(formatWhen('2025-12-04T18:37:00Z', 'Europe/Belgrade', now), '4 Dec 2025, 19:37')
  assert.equal(formatWhen('2027-01-01T09:00:00Z', 'Europe/Belgrade', now), '1 Jan 2027, 10:00')
})

test('mid-sentence wording, dates without time, and missing values', () => {
  assert.equal(formatWhenInSentence('2026-12-07T09:30:00Z', 'Europe/Belgrade', now), 'tomorrow 10:30')
  assert.equal(formatWhenInSentence('2026-12-06T14:30:00Z', 'Europe/Belgrade', now), '15:30')
  assert.equal(formatDate('2026-12-06T23:30:00Z'), '7 Dec 2026')
  for (const missing of [null, undefined, '', 'not a date']) {
    assert.equal(formatTime(missing), null)
    assert.equal(formatWhen(missing), null)
    assert.equal(formatDate(missing), null)
  }
})
