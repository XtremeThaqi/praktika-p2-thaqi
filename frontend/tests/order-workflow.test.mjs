import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canMarkReady, formatInZone, localInputToUtc, OVERDUE_READY_LABEL,
  preparationLabel, readyCountdown, statusLabel, suggestedEstimatedReadyLocal, suggestedPrepMinutes,
} from '../src/lib/order-workflow.ts'

const NOW = Date.parse('2026-11-19T10:00:00Z')

test('maps every order and preparation status to a readable label', () => {
  assert.equal(statusLabel('pending'), 'Pending')
  assert.equal(statusLabel('accepted'), 'Accepted')
  assert.equal(statusLabel('preparing'), 'Preparing')
  assert.equal(statusLabel('ready'), 'Ready for pickup')
  assert.equal(statusLabel('completed'), 'Completed')
  assert.equal(statusLabel('rejected'), 'Rejected')
  assert.equal(statusLabel('cancelled'), 'Cancelled')
  assert.equal(statusLabel('unexpected'), 'unexpected')
  assert.equal(preparationLabel('pending'), 'Pending')
  assert.equal(preparationLabel('in_progress'), 'In progress')
  assert.equal(preparationLabel('completed'), 'Completed')
})

test('computes the remaining minutes from the stored UTC deadline and handles expiry without changing status', () => {
  assert.deepEqual(readyCountdown('2026-11-19T10:10:00Z', NOW), {
    minutes: 10,
    overdue: false,
    label: '10 min remaining',
  })
  assert.equal(readyCountdown('2026-11-19T10:00:01Z', NOW).minutes, 1)
  assert.deepEqual(readyCountdown('2026-11-19T10:00:00Z', NOW), {
    minutes: 0,
    overdue: true,
    label: OVERDUE_READY_LABEL,
  })
  assert.equal(readyCountdown('2026-11-19T09:59:00Z', NOW).overdue, true)
  assert.equal(readyCountdown('not-a-date', NOW).label, 'Waiting for the restaurant to set a time.')
  assert.equal(readyCountdown(null, NOW).overdue, false)
})

test('never treats an overdue deadline as completed preparation or as permission to mark ready', () => {
  const overdue = readyCountdown('2026-11-19T09:00:00Z', NOW)
  assert.equal(overdue.overdue, true)
  assert.equal(overdue.label, OVERDUE_READY_LABEL)
  assert.equal(canMarkReady({ items_total: 2, items_completed: 1, all_items_completed: false, packaging_confirmed: false }), false)
  assert.equal(canMarkReady({ items_total: 2, items_completed: 2, all_items_completed: true, packaging_confirmed: false }), false)
  assert.equal(canMarkReady({ items_total: 0, items_completed: 0, all_items_completed: true, packaging_confirmed: true }), false)
  assert.equal(canMarkReady({ items_total: 2, items_completed: 2, all_items_completed: true, packaging_confirmed: true }), true)
})


test('converts datetime-local values to UTC and suggests a future deadline', () => {
  assert.equal(localInputToUtc(''), null)
  assert.equal(localInputToUtc('not-a-date'), null)
  const local = '2026-11-19T12:30'
  const utc = localInputToUtc(local)
  assert.ok(utc)
  assert.equal(Date.parse(utc), Date.parse(local))

  const requested = '2026-11-19T13:00:00Z'
  const suggested = suggestedEstimatedReadyLocal(requested, 20, NOW)
  assert.equal(Date.parse(suggested), Date.parse(requested))

  const fallback = suggestedEstimatedReadyLocal('2026-11-19T09:00:00Z', 15, NOW)
  assert.equal(Date.parse(fallback), NOW + 15 * 60_000)
})

test('formats an absolute time in the branch timezone', () => {
  assert.equal(formatInZone('2026-11-19T12:00:00Z', 'Europe/Belgrade', new Date('2026-11-19T08:00:00Z')), '13:00')
  assert.equal(formatInZone('2026-11-19T12:00:00Z', 'Europe/Belgrade', new Date('2026-11-21T08:00:00Z')), '19 Nov, 13:00')
  assert.equal(formatInZone(null, 'UTC'), 'Not set')
  assert.equal(formatInZone('invalid', 'UTC'), 'Not set')
})

test('suggests the longest dish time from the server, then the branch default, then 20 minutes', () => {
  assert.equal(suggestedPrepMinutes({ suggested_prep_minutes: 18 }, 25), 18)
  assert.equal(suggestedPrepMinutes({ suggested_prep_minutes: 0 }, 25), 25)
  assert.equal(suggestedPrepMinutes({}, 25), 25)
  assert.equal(suggestedPrepMinutes({ suggested_prep_minutes: null }, null), 20)
  assert.equal(suggestedPrepMinutes({ suggested_prep_minutes: Number.NaN }, undefined), 20)
  // The suggestion for an ASAP order is now plus the longest dish.
  assert.equal(Date.parse(suggestedEstimatedReadyLocal(null, suggestedPrepMinutes({ suggested_prep_minutes: 18 }, 25), NOW)), NOW + 18 * 60_000)
})
