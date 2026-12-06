import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { openingState } from '../src/lib/restaurant-hours.ts'

// The same cases run in the backend (tests/Unit/OpeningScheduleTest.php) against
// OpeningSchedule::isOpenAt, which decides the directory's "open now" filter.
// If either side changes its rules, one of the two suites fails.
const fixture = JSON.parse(readFileSync(new URL('../../backend/tests/Fixtures/opening-hours-cases.json', import.meta.url), 'utf8'))
const asOpen = { open: true, closed: false, unknown: null }

for (const item of fixture.cases) {
  test(`open now parity: ${item.name}`, () => {
    const state = openingState(fixture.schedules[item.schedule], item.timezone, new Date(item.now))
    assert.equal(asOpen[state.state], item.open)
  })
}

test('an all-day record reads as open 24 hours, right up to 23:59', () => {
  const allDay = fixture.schedules.wednesday_all_day
  assert.equal(openingState(allDay, 'Europe/Belgrade', new Date('2026-11-18T22:59:00Z')).label, 'Open 24 hours')
})
