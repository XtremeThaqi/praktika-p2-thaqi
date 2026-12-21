import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

// Grid items stretch to the row's height by default, so expanding one card made
// its neighbour look open but blank.
test('manager order cards keep their own height in the two-column grid', () => {
  const page = source('pages/ManagerOrdersPage.tsx')
  assert.equal(page.match(/<ul className="mt-3 grid items-start gap-2\.5 xl:grid-cols-2">/g)?.length, 2)
  assert.doesNotMatch(page, /<ul className="mt-3 grid gap-2\.5/)
})

test('History waits for a change after the order was placed', () => {
  const card = source('components/ManagerOrderCard.tsx')
  assert.match(card, /const hasHistory = order\.status_history\.some\(\(entry\) => entry\.from_status !== null\) \|\| order\.ready_time_history\.length > 0/)
  assert.match(card, /\{hasHistory && <details/)
})

// "·" wrapped to the start or end of a line; the summary uses gaps instead.
test('the card summary separates its parts with gaps, not dots', () => {
  const card = source('components/ManagerOrderCard.tsx')
  const summary = card.slice(card.indexOf('let when'), card.indexOf('<div className={`flex shrink-0'))
  assert.doesNotMatch(summary, /·/)
  assert.match(summary, /flex flex-wrap items-center gap-x-3 text-sm/)
})
