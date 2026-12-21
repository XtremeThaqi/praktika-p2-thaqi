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
  const summary = card.slice(card.indexOf('let when'), card.indexOf("{section === 'new' && <div"))
  assert.doesNotMatch(summary, /·/)
  assert.match(summary, /flex flex-wrap items-center gap-x-3 text-sm/)
})

// UX review: Cancel was the main visible button on cards that are going well.
test('cancelling waits in the open card as "Cancel order…", and its dialog closes with "Keep order"', () => {
  const card = source('components/ManagerOrderCard.tsx')
  const header = card.slice(card.indexOf('return <li'), card.indexOf('<div id={detailsId}'))
  assert.doesNotMatch(header, /onCancel/)
  assert.match(card.slice(card.indexOf('<div id={detailsId}')), /onClick=\{props\.onCancel\}>Cancel order…<\/button>/)
  const page = source('pages/ManagerOrdersPage.tsx')
  assert.equal(page.match(/dismissLabel="Keep order"/g)?.length, 2)
  assert.match(source('components/ManagementActionDialog.tsx'), /dismissLabel = 'Back'/)
  assert.doesNotMatch(source('components/OrderDeadlineDialog.tsx'), />Cancel</)
})

test('no NEW badge under the New heading, and only Paid gets a payment badge', () => {
  const card = source('components/ManagerOrderCard.tsx')
  assert.doesNotMatch(card, />New</)
  assert.doesNotMatch(card, /'Unpaid'/)
  assert.match(card, /\{!closed && paid && <StatusBadge tone="success">Paid<\/StatusBadge>\}/)
})

test('one undo toast at a time, under the header on a phone', () => {
  const toast = source('components/UndoToast.tsx')
  assert.match(toast, /pending\.slice\(-1\)/)
  assert.match(toast, /top-\[calc\(4\.5rem\+0\.5rem\)\][^"]*sm:top-auto sm:bottom-0/)
})

test('the pickup ready list counts items by quantity and says one thing after a handover', () => {
  const page = source('pages/PickupOrdersPage.tsx')
  assert.doesNotMatch(page, /order\.items\.length/)
  assert.match(page, /setSuccess\(`Order #\$\{orderId\} handed over\.`\)/)
  assert.doesNotMatch(page, /can’t be used again/)
})
