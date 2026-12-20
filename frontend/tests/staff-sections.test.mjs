import assert from 'node:assert/strict'
import test from 'node:test'
import { deadlineTimer } from '../src/lib/staff-display.ts'
import {
  firstName,
  groupKitchenOrders,
  groupManagerOrders,
  kitchenStage,
  managerSection,
  newArrivals,
  timerTone,
  waitingLabel,
  waitingTooLong,
  withItemCompleted,
} from '../src/lib/staff-sections.ts'

const now = Date.parse('2026-12-06T16:00:00Z')
const at = (minutes) => new Date(now + minutes * 60_000).toISOString()
const order = (id, status, extra = {}) => ({ id, status, created_at: at(-10), estimated_ready_at_utc: null, requested_pickup_at_utc: null, status_history: [], ...extra })

test('orders fall into New, In progress, Ready and Finished', () => {
  assert.equal(managerSection('pending'), 'new')
  assert.equal(managerSection('accepted'), 'progress')
  assert.equal(managerSection('preparing'), 'progress')
  assert.equal(managerSection('ready'), 'ready')
  for (const status of ['completed', 'rejected', 'cancelled']) assert.equal(managerSection(status), 'finished')
})

test('new orders newest first, work by ready time, finished by when they closed', () => {
  const groups = groupManagerOrders([
    order(1, 'pending', { created_at: at(-9) }),
    order(2, 'pending', { created_at: at(-1) }),
    order(3, 'preparing', { estimated_ready_at_utc: at(20) }),
    order(4, 'accepted', { estimated_ready_at_utc: at(5) }),
    order(5, 'completed', { created_at: at(-60), status_history: [{ changed_at_utc: at(-2) }] }),
    order(6, 'cancelled', { created_at: at(-30), status_history: [{ changed_at_utc: at(-20) }] }),
    order(7, 'ready', { estimated_ready_at_utc: at(-1) }),
    order(2, 'pending', { created_at: at(-1) }),
  ])
  assert.deepEqual(groups.new.map((entry) => entry.id), [2, 1], 'and an order listed twice shows once')
  assert.deepEqual(groups.progress.map((entry) => entry.id), [4, 3])
  assert.deepEqual(groups.ready.map((entry) => entry.id), [7])
  assert.deepEqual(groups.finished.map((entry) => entry.id), [5, 6])
})

test('a new order waiting more than three minutes is flagged', () => {
  assert.equal(waitingTooLong({ status: 'pending', created_at: at(-3) }, now), false)
  assert.equal(waitingTooLong({ status: 'pending', created_at: at(-3.1) }, now), true)
  assert.equal(waitingTooLong({ status: 'accepted', created_at: at(-30) }, now), false)
  assert.equal(waitingLabel(at(-0.5), now), 'just now')
  assert.equal(waitingLabel(at(-4), now), '4 min')
  assert.equal(waitingLabel(at(-65), now), '1 h 5 min')
})

test('only orders that arrive after the screen opened are announced', () => {
  const list = [order(1, 'pending'), order(2, 'pending'), order(3, 'accepted')]
  assert.deepEqual(newArrivals(null, list), [])
  assert.deepEqual(newArrivals(new Set([1]), list), [2])
  assert.deepEqual(newArrivals(new Set([1, 2]), list), [])
})

test('cards use the first name only', () => {
  assert.equal(firstName('Arta Krasniqi'), 'Arta')
  assert.equal(firstName('  Dren  '), 'Dren')
  assert.equal(firstName(''), 'Customer')
  assert.equal(firstName(null), 'Customer')
})

test('the timer is calm, orange from five minutes before, red once late', () => {
  assert.equal(timerTone(at(12), now), 'calm')
  assert.equal(timerTone(at(5), now), 'soon')
  assert.equal(timerTone(at(-0.5), now), 'soon', 'due now is not late yet')
  assert.equal(timerTone(at(-2), now), 'late')
  assert.equal(timerTone(null, now), 'none')
})

test('a pending order without a ready time shows no timer and is not late', () => {
  const pending = order(1, 'pending', { created_at: at(-1) })
  assert.equal(pending.estimated_ready_at_utc, null)
  assert.equal(timerTone(pending.estimated_ready_at_utc, now), 'none')
  assert.deepEqual(deadlineTimer(pending.estimated_ready_at_utc, now), { label: 'No ready time yet', late: false, soon: false })
  assert.equal(waitingTooLong(pending, now), false)
  assert.equal(waitingTooLong({ ...pending, created_at: at(-4) }, now), true)
  assert.deepEqual(groupManagerOrders([pending]).new, [pending])
})

const prep = (total, done) => ({ items_total: total, items_completed: done, all_items_completed: total > 0 && done >= total, packaging_confirmed: false })

test('kitchen tickets sit in To start, Cooking or Ready to pack, earliest deadline first', () => {
  assert.equal(kitchenStage({ status: 'accepted', preparation: prep(2, 0) }), 'start')
  assert.equal(kitchenStage({ status: 'preparing', preparation: prep(2, 1) }), 'cooking')
  assert.equal(kitchenStage({ status: 'preparing', preparation: prep(2, 2) }), 'pack')
  assert.equal(kitchenStage({ status: 'preparing', preparation: prep(0, 0) }), 'cooking', 'an empty order is never offered packing')
  assert.equal(kitchenStage({ status: 'ready', preparation: prep(2, 2) }), null)
  const groups = groupKitchenOrders([
    { id: 1, status: 'accepted', estimated_ready_at_utc: at(30), preparation: prep(1, 0) },
    { id: 2, status: 'accepted', estimated_ready_at_utc: at(10), preparation: prep(1, 0) },
    { id: 3, status: 'preparing', estimated_ready_at_utc: at(5), preparation: prep(2, 2) },
    { id: 4, status: 'ready', estimated_ready_at_utc: at(1), preparation: prep(1, 1) },
  ])
  assert.deepEqual(groups.start.map((entry) => entry.id), [2, 1])
  assert.deepEqual(groups.pack.map((entry) => entry.id), [3])
  assert.deepEqual(groups.cooking, [])
})

test('finishing an item updates the count, and the last one makes the order ready to pack', () => {
  const ticket = { status: 'preparing', items: [{ id: 1, preparation_status: 'pending' }, { id: 2, preparation_status: 'in_progress' }], preparation: prep(2, 0) }
  const one = withItemCompleted(ticket, 1)
  assert.equal(one.items[0].preparation_status, 'completed')
  assert.equal(one.preparation.items_completed, 1)
  assert.equal(one.preparation.all_items_completed, false)
  const both = withItemCompleted(one, 2)
  assert.equal(both.preparation.all_items_completed, true)
  assert.equal(withItemCompleted(both, 2), both, 'a finished item stays as it is')
  assert.equal(ticket.items[0].preparation_status, 'pending', 'the original is untouched')
})
