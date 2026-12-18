import assert from 'node:assert/strict'
import test from 'node:test'
import { bookingDayProblem, bookingWindowMessage, groupSlotsByPartOfDay, partOfDay } from '../src/lib/checkout.ts'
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

test('pickup slots are grouped by the branch’s part of the day', () => {
  const slot = (utc, available = true) => ({ starts_at: utc, ends_at: utc, available, remaining: available ? 3 : 0 })
  // Belgrade is UTC+1 in December.
  const slots = [slot('2026-12-18T10:30:00Z'), slot('2026-12-18T11:00:00Z', false), slot('2026-12-18T15:45:00Z'), slot('2026-12-18T16:00:00Z')]
  assert.equal(partOfDay('2026-12-18T10:30:00Z', zone), 'morning')
  assert.equal(partOfDay('2026-12-18T11:00:00Z', zone), 'afternoon')
  assert.equal(partOfDay('2026-12-18T16:00:00Z', zone), 'evening')
  assert.deepEqual(groupSlotsByPartOfDay(slots, zone).map(({ part, slots: inPart, available }) => [part, inPart.length, available]), [
    ['morning', 1, 1],
    ['afternoon', 2, 1],
    ['evening', 1, 1],
  ])
  assert.deepEqual(groupSlotsByPartOfDay([], zone), [])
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
