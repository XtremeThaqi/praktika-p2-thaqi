import assert from 'node:assert/strict'
import test from 'node:test'
import { actionReason, ORDER_QUICK_REASONS } from '../src/lib/action-reason.ts'
import { addShift, allDay, intervalsFor, isAllDay, replaceDay, setAllDay, setOpen, withTimes } from '../src/lib/weekly-hours.ts'

test('a quick reason is enough to reject or cancel; typed details are added to it', () => {
  for (const reason of ORDER_QUICK_REASONS) {
    assert.ok(reason.length >= 8, `${reason} passes the API's 8-character minimum`)
    assert.deepEqual(actionReason(reason, ''), { reason })
  }
  assert.deepEqual(actionReason('Too busy', '  back at 6 '), { reason: 'Too busy: back at 6' })
  assert.deepEqual(actionReason(null, 'Oven is broken'), { reason: 'Oven is broken' })
  assert.match(actionReason(null, 'no', true).error, /Pick a reason or write one/)
  assert.match(actionReason(null, 'no', false).error, /^Write a reason of at least 8/)
  assert.match(actionReason('Too busy', 'x'.repeat(500)).error, /under 500/)
})

test('opening hours are edited one weekday at a time, and 24 hours is midnight to midnight', () => {
  let hours = setOpen([], 3, true)
  assert.deepEqual(hours, [{ weekday: 3, opens_at: '09:00', closes_at: '17:00', closes_next_day: false }])
  hours = setOpen(hours, 1, true)
  assert.deepEqual(hours.map((row) => row.weekday), [1, 3], 'kept in weekday order')

  hours = setAllDay(hours, 1, true)
  assert.deepEqual(intervalsFor(hours, 1), [allDay(1)])
  assert.ok(isAllDay(intervalsFor(hours, 1)))
  assert.deepEqual(allDay(1), { weekday: 1, opens_at: '00:00', closes_at: '00:00', closes_next_day: true })
  assert.equal(isAllDay(intervalsFor(setAllDay(hours, 1, false), 1)), false)

  hours = addShift(hours, 3)
  assert.equal(intervalsFor(hours, 3).length, 2)
  assert.equal(isAllDay(intervalsFor(hours, 3)), false)
  hours = setOpen(hours, 3, false)
  assert.deepEqual(intervalsFor(hours, 3), [], 'unticking Open closes the day')
  assert.deepEqual(replaceDay(hours, 1, []), [])
})

test('a closing time at or before the opening time runs past midnight', () => {
  const shift = { weekday: 5, opens_at: '09:00', closes_at: '17:00', closes_next_day: false }
  assert.equal(withTimes(shift, '18:00', '01:00').closes_next_day, true)
  assert.equal(withTimes(shift, '18:00', '23:00').closes_next_day, false)
})
