import assert from 'node:assert/strict'
import test from 'node:test'
import { byDeadline, deadlineTimer, formatDuration, itemPreparationLabel, kitchenStep, managerPaymentLabel, pickupLine } from '../src/lib/staff-display.ts'

const now = Date.parse('2026-12-06T16:00:00Z') // 17:00 in Belgrade

test('the timer says how long is left, or how late, once', () => {
  assert.deepEqual(deadlineTimer('2026-12-06T16:12:00Z', now), { label: '12 min left', late: false, soon: false })
  assert.deepEqual(deadlineTimer('2026-12-06T16:04:30Z', now), { label: '5 min left', late: false, soon: true })
  assert.deepEqual(deadlineTimer('2026-12-06T15:59:30Z', now), { label: 'Due now', late: false, soon: true })
  assert.deepEqual(deadlineTimer('2026-12-06T15:52:00Z', now), { label: 'Late by 8 min', late: true, soon: false })
  assert.deepEqual(deadlineTimer('2026-12-06T13:55:00Z', now), { label: 'Late by 2 h 5 min', late: true, soon: false })
  assert.deepEqual(deadlineTimer('2026-11-25T15:00:00Z', now), { label: 'Late by 11 days', late: true, soon: false })
  assert.equal(deadlineTimer('2026-12-06T19:00:00Z', now).label, '3 h left')
  assert.equal(deadlineTimer(null, now).label, 'No ready time yet')
  assert.equal(deadlineTimer('nope', now).label, 'No ready time yet')
})

test('long durations read in hours and days, not hundreds of minutes', () => {
  assert.equal(formatDuration(8), '8 min')
  assert.equal(formatDuration(59), '59 min')
  assert.equal(formatDuration(60), '1 h')
  assert.equal(formatDuration(135), '2 h 15 min')
  assert.equal(formatDuration(24 * 60 - 1), '23 h 59 min')
  assert.equal(formatDuration(24 * 60), '1 day')
  assert.equal(formatDuration(11 * 24 * 60 + 300), '11 days')
})

test('rejected and cancelled orders take no payment and leave nothing pending', () => {
  for (const status of ['rejected', 'cancelled']) {
    assert.equal(managerPaymentLabel(status, { status: 'unpaid' }), 'No payment taken')
    assert.equal(managerPaymentLabel(status, null), 'No payment taken')
    assert.equal(itemPreparationLabel(status, 'pending'), 'Not prepared')
    assert.equal(itemPreparationLabel(status, 'in_progress'), 'Not prepared')
    assert.equal(itemPreparationLabel(status, 'completed'), 'Completed')
  }
  assert.equal(managerPaymentLabel('ready', { status: 'unpaid' }), 'Pay at pickup')
  assert.equal(managerPaymentLabel('completed', { status: 'paid' }), 'Paid')
  assert.equal(managerPaymentLabel('pending', null), 'No payment record')
  assert.equal(itemPreparationLabel('accepted', 'pending'), 'Pending')
  assert.equal(itemPreparationLabel('preparing', 'in_progress'), 'In progress')
})

test('ASAP orders never read "Not set"; scheduled ones show their time', () => {
  assert.equal(pickupLine('asap', null, 'Europe/Belgrade', now), 'As soon as possible')
  assert.equal(pickupLine('scheduled', '2026-12-06T18:00:00Z', 'Europe/Belgrade', now), 'Pickup at 19:00')
  assert.equal(pickupLine('scheduled', '2026-12-07T09:30:00Z', 'Europe/Belgrade', now), 'Pickup tomorrow 10:30')
  assert.equal(pickupLine('scheduled', '2026-12-09T09:30:00Z', 'Europe/Belgrade', now), 'Pickup 9 Dec, 10:30')
  assert.equal(pickupLine('scheduled', null, 'Europe/Belgrade', now), 'Scheduled pickup')
})

test('a kitchen card has one next step, following the same rules as the API', () => {
  const prep = (overrides) => ({ items_total: 2, all_items_completed: false, packaging_confirmed: false, ...overrides })
  assert.equal(kitchenStep({ status: 'accepted', preparation: prep() }), 'start')
  assert.equal(kitchenStep({ status: 'preparing', preparation: prep() }), 'items')
  assert.equal(kitchenStep({ status: 'preparing', preparation: prep({ all_items_completed: true }) }), 'packaging')
  assert.equal(kitchenStep({ status: 'preparing', preparation: prep({ all_items_completed: true, packaging_confirmed: true }) }), 'ready')
  assert.equal(kitchenStep({ status: 'preparing', preparation: prep({ items_total: 0, all_items_completed: true, packaging_confirmed: true }) }), 'items', 'An empty order is never offered Mark ready.')
  assert.equal(kitchenStep({ status: 'ready', preparation: prep() }), 'done')
  assert.equal(kitchenStep({ status: 'completed', preparation: prep() }), null)
})

test('orders are sorted by deadline, earliest first, without a deadline last', () => {
  const orders = [
    { id: 4, estimated_ready_at_utc: '2026-12-06T17:00:00Z' },
    { id: 9, estimated_ready_at_utc: null, requested_pickup_at_utc: '2026-12-06T18:00:00Z' },
    { id: 5, estimated_ready_at_utc: '2026-12-06T16:05:00Z' },
    { id: 2, estimated_ready_at_utc: '2026-12-06T17:00:00Z' },
    { id: 8, estimated_ready_at_utc: null },
  ]
  assert.deepEqual(byDeadline(orders).map((order) => order.id), [5, 2, 4, 9, 8])
  assert.equal(orders[0].id, 4, 'The input is not changed.')
})
