import assert from 'node:assert/strict'
import test from 'node:test'
import { bookingDayProblem, bookingWindowMessage, slotsToShow } from '../src/lib/checkout.ts'
import { addDays, nextOpening, nextOpeningLabel } from '../src/lib/restaurant-hours.ts'

const zone = 'Europe/Belgrade'
// Monday to Friday 11:00–22:00, Saturday 12:00–23:00, closed on Sunday.
const hours = [
  ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens_at: '11:00', closes_at: '22:00', closes_next_day: false })),
  { weekday: 6, opens_at: '12:00', closes_at: '23:00', closes_next_day: false },
]

test('nextOpening finds a shift later today, tomorrow, or after a closed day', () => {
  // Wednesday 2026-12-16, 08:00 in Belgrade (07:00 UTC): opens later today.
  const morning = nextOpening(hours, zone, new Date('2026-12-16T07:00:00Z'))
  assert.deepEqual(morning, { date: '2026-12-16', time: '11:00', daysAhead: 0, weekday: 3 })
  assert.equal(nextOpeningLabel(morning), 'opens 11:00')

  // Friday 2026-12-18, 23:00 local: Saturday opens at noon.
  const late = nextOpening(hours, zone, new Date('2026-12-18T22:00:00Z'))
  assert.deepEqual(late, { date: '2026-12-19', time: '12:00', daysAhead: 1, weekday: 6 })
  assert.equal(nextOpeningLabel(late), 'opens tomorrow 12:00')

  // Saturday 2026-12-19, 23:30 local: Sunday is closed, so Monday.
  const weekend = nextOpening(hours, zone, new Date('2026-12-19T22:30:00Z'))
  assert.deepEqual(weekend, { date: '2026-12-21', time: '11:00', daysAhead: 2, weekday: 1 })
  assert.equal(nextOpeningLabel(weekend), 'opens Monday 11:00')
})

test('nextOpening gives up on missing hours or an unreadable timezone', () => {
  assert.equal(nextOpening([], zone), null)
  assert.equal(nextOpening(hours, 'Not/AZone'), null)
})

test('addDays moves calendar dates across month and year ends', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02')
  assert.equal(addDays('2026-02-27', 2), '2026-03-01')
})

test('checkout offers the next six free pickup times, then the rest on request', () => {
  const slot = (minute, available = true) => ({ starts_at: `2026-12-18T10:${String(minute).padStart(2, '0')}:00Z`, ends_at: '', available, remaining: available ? 3 : 0 })
  const slots = [slot(0), slot(5, false), ...[10, 15, 20, 25, 30, 35, 40, 45].map((minute) => slot(minute))]
  const first = slotsToShow(slots, '', false)
  assert.equal(first.shown.length, 6)
  assert.ok(first.shown.every((entry) => entry.available), 'full times are not offered')
  assert.equal(first.shown[1].starts_at, '2026-12-18T10:10:00Z')
  assert.equal(first.more, 3)
  assert.equal(slotsToShow(slots, '', true).shown.length, 9)
  assert.equal(slotsToShow(slots, '', true).more, 0)
  const picked = slotsToShow(slots, '2026-12-18T10:45:00Z', false)
  assert.equal(picked.shown.at(-1).starts_at, '2026-12-18T10:45:00Z', 'a picked later time stays visible')
  assert.equal(picked.more, 2)
  assert.deepEqual(slotsToShow(slots.slice(0, 4), '', false), { shown: [slots[0], slots[2], slots[3]], more: 0 })
  assert.deepEqual(slotsToShow([], '', false), { shown: [], more: 0 })
})

test('the pickup day must sit inside the booking window', () => {
  assert.equal(bookingDayProblem('2026-12-18', '2026-12-18', '2026-12-25'), null)
  assert.equal(bookingDayProblem('2026-12-25', '2026-12-18', '2026-12-25'), null)
  assert.equal(bookingDayProblem('2026-12-26', '2026-12-18', '2026-12-25'), 'too-far')
  assert.equal(bookingDayProblem('2026-12-17', '2026-12-18', '2026-12-25'), 'past')
  assert.equal(bookingDayProblem('2027-06-01', '2026-12-18', null), null)
  assert.equal(bookingWindowMessage(7), 'You can book up to 7 days ahead.')
  assert.equal(bookingWindowMessage(1), 'You can book up to 1 day ahead.')
})
