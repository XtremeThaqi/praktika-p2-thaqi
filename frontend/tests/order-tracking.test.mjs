import assert from 'node:assert/strict'
import test from 'node:test'
import {
  directionsHref,
  liveIndicator,
  orderActivity,
  pickupTimeCard,
  RECONNECT_GIVE_UP_AFTER_MS,
  RECONNECT_NOTICE_AFTER_MS,
  timeUntilLabel,
  trackingSummary,
} from '../src/lib/order-tracking.ts'
import { ORDER_PROGRESS_STAGES } from '../src/lib/order-progress.ts'
import { CUSTOMER_STATUS_LABELS, ORDER_STEPS } from '../src/lib/customer-display.ts'

const NOW = Date.parse('2026-12-05T17:00:00Z')
const minutes = (count) => new Date(NOW + count * 60_000).toISOString()

const order = (overrides = {}) => ({
  status: 'pending',
  restaurant: { id: 1, name: 'Furra e Çarshisë' },
  branch: { id: 1, name: 'Qendër', city: 'Lipjan', timezone: 'UTC', pickup_instructions: null },
  pickup_mode: 'asap',
  requested_pickup_at_utc: null,
  estimated_ready_at_utc: null,
  total_cents: 1250,
  payment: { status: 'unpaid' },
  status_history: [{ version: 1, from_status: null, to_status: 'pending', reason: null, changed_at_utc: minutes(-5) }],
  ready_time_history: [],
  ...overrides,
})

test('one set of status names is shared by tracking, account steps and progress', () => {
  assert.deepEqual(ORDER_PROGRESS_STAGES.map((stage) => stage.label), ['Placed', 'Accepted', 'Preparing', 'Ready', 'Collected'])
  assert.deepEqual([...ORDER_STEPS], ORDER_PROGRESS_STAGES.slice(0, 4).map((stage) => stage.label))
  for (const status of ['pending', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled']) {
    assert.equal(trackingSummary(order({ status }), NOW).status, CUSTOMER_STATUS_LABELS[status])
  }
})

test('the status card says what is happening and what to do next', () => {
  const pending = trackingSummary(order(), NOW)
  assert.equal(pending.lead, 'Waiting for the restaurant to accept your order.')

  const preparing = trackingSummary(order({ status: 'preparing', estimated_ready_at_utc: minutes(25) }), NOW)
  assert.equal(preparing.lead, 'The kitchen is making your order.')
  assert.match(preparing.next, /^Plan to arrive around /)

  const late = trackingSummary(order({ status: 'preparing', estimated_ready_at_utc: minutes(-3) }), NOW)
  assert.match(late.next, /^It was due around /)
  assert.equal(late.status, 'Preparing', 'a passed estimate never marks the order ready')

  const ready = trackingSummary(order({ status: 'ready' }), NOW)
  assert.equal(ready.tone, 'ready')
  assert.equal(ready.next, 'Show this code and pay €12.50 at the counter.')
  assert.equal(trackingSummary(order({ status: 'ready', payment: { status: 'paid' } }), NOW).next, 'Show this code at the counter.')
})

test('rejected and cancelled orders are calm, give the reason and the payment outcome', () => {
  const rejected = trackingSummary(order({
    status: 'rejected',
    status_history: [
      { version: 1, from_status: null, to_status: 'pending', reason: null, changed_at_utc: minutes(-10) },
      { version: 2, from_status: 'pending', to_status: 'rejected', reason: ' Out of dough ', changed_at_utc: minutes(-8) },
    ],
  }), NOW)
  assert.equal(rejected.tone, 'stopped')
  assert.equal(rejected.lead, 'The restaurant couldn’t take this order.')
  assert.equal(rejected.reason, 'Out of dough')
  assert.equal(rejected.next, 'No payment was collected.')

  const cancelled = trackingSummary(order({ status: 'cancelled', restaurant: null }), NOW)
  assert.equal(cancelled.lead, 'This order was cancelled.')
  assert.equal(cancelled.reason, null)
})

test('the pickup time card changes with the status and never invents a time', () => {
  assert.deepEqual(pickupTimeCard(order(), NOW), {
    label: 'You asked for', value: 'As soon as possible', detail: 'The restaurant sets a ready time when it accepts.', late: false,
  })
  const accepted = pickupTimeCard(order({ status: 'accepted', estimated_ready_at_utc: minutes(25) }), NOW)
  assert.equal(accepted.label, 'Ready around')
  // The viewer's own locale decides the clock: 17:25 or 5:25 PM (CI runs en-US).
  assert.match(accepted.value, /^(17.?25|5.?25\s?PM)$/i)
  assert.equal(accepted.detail, 'In 25 min')
  assert.equal(pickupTimeCard(order({ status: 'accepted' }), NOW).value, 'Not set yet')
  const late = pickupTimeCard(order({ status: 'preparing', estimated_ready_at_utc: minutes(-1) }), NOW)
  assert.equal(late.late, true)
  assert.equal(late.detail, 'Running a little late')
  for (const status of ['ready', 'completed', 'rejected', 'cancelled']) assert.equal(pickupTimeCard(order({ status }), NOW), null)
})

test('countdown wording', () => {
  assert.equal(timeUntilLabel(null), null)
  assert.equal(timeUntilLabel(0), null)
  assert.equal(timeUntilLabel(5), 'In 5 min')
  assert.equal(timeUntilLabel(60), 'In 1 h')
  assert.equal(timeUntilLabel(65), 'In 1 h 5 min')
})

test('live indicator stays quiet through short drops and offers refresh only after retrying', () => {
  assert.equal(liveIndicator('connected', null, NOW), 'live')
  assert.equal(liveIndicator('unconfigured', null, NOW), 'unavailable')
  assert.equal(liveIndicator('reconnecting', NOW, NOW), 'connecting')
  assert.equal(liveIndicator('reconnecting', NOW - RECONNECT_NOTICE_AFTER_MS + 1, NOW), 'connecting')
  assert.equal(liveIndicator('offline', NOW - RECONNECT_NOTICE_AFTER_MS, NOW), 'reconnecting')
  assert.equal(liveIndicator('reconnecting', NOW - RECONNECT_GIVE_UP_AFTER_MS, NOW), 'failed')
})

test('directions come from the saved address only', () => {
  assert.equal(directionsHref({ address_line_1: 'Rruga Adem Jashari 12', postal_code: '14000', city: 'Lipjan' }),
    'https://www.google.com/maps/search/?api=1&query=Rruga%20Adem%20Jashari%2012%2C%2014000%20Lipjan')
  assert.equal(directionsHref({ address_line_1: 'Rruga Demo 1', postal_code: null, city: 'Lipjan' }),
    'https://www.google.com/maps/search/?api=1&query=Rruga%20Demo%201%2C%20Lipjan')
  assert.equal(directionsHref({ address_line_1: '  ', postal_code: null, city: 'Lipjan' }), null)
  assert.equal(directionsHref(null), null)
})

test('order activity uses the shared names and merges ready-time changes in order', () => {
  const entries = orderActivity(order({
    status: 'accepted',
    status_history: [
      { version: 1, from_status: null, to_status: 'pending', reason: null, changed_at_utc: minutes(-10) },
      { version: 2, from_status: 'pending', to_status: 'accepted', reason: null, changed_at_utc: minutes(-8) },
    ],
    ready_time_history: [{ previous_ready_at_utc: minutes(10), new_ready_at_utc: minutes(20), changed_at_utc: minutes(-2), reason: 'Busy kitchen' }],
  }), new Date(NOW))
  assert.deepEqual(entries.map((entry) => entry.title.replace(/\d{1,2}:\d{2}.*$/, 'T')), ['Placed', 'Accepted', 'Ready time changed to T'])
  assert.equal(entries[2].detail, 'Busy kitchen')
})

test('the cancel button follows the backend’s can_cancel, never a guess', async () => {
  const { canCustomerCancel, cancelRefusedMessage } = await import('../src/lib/order-tracking.ts')
  assert.equal(canCustomerCancel({ can_cancel: true }), true)
  assert.equal(canCustomerCancel({ can_cancel: false }), false)
  assert.equal(canCustomerCancel({}), false, 'an older response without the field shows no button')
  assert.equal(cancelRefusedMessage('accepted', true), 'The restaurant accepted your order just before you cancelled, so it can no longer be cancelled here. If you need to change it, call the restaurant.')
  assert.equal(cancelRefusedMessage('preparing', false), 'The restaurant accepted your order just before you cancelled, so it can no longer be cancelled here.')
  assert.equal(cancelRefusedMessage('rejected', true), 'This order was already rejected, so there was nothing to cancel.')
})

test('an order that will not open says when a staff account is signed in', async () => {
  const { orderNotFoundCopy } = await import('../src/lib/order-tracking.ts')
  const customer = { name: 'Arta Krasniqi', is_platform_admin: false, memberships: [] }
  const pickup = { name: 'Demo Pickup', is_platform_admin: false, memberships: [{ branch_id: 1, role: 'pickup' }] }
  const admin = { name: 'Demo Administrator', is_platform_admin: true, memberships: [] }

  const own = orderNotFoundCopy(customer)
  assert.equal(own.title, 'We couldn’t find this order')
  assert.equal(own.staffName, null)
  assert.equal(orderNotFoundCopy(null).staffName, null)

  const staff = orderNotFoundCopy(pickup)
  assert.equal(staff.title, 'This order is on another account')
  assert.equal(staff.staffName, 'Demo Pickup')
  assert.match(staff.body, /signed in as Demo Pickup, a staff account/)
  assert.match(staff.body, /Sign in as the customer/)
  assert.equal(orderNotFoundCopy(admin).staffName, 'Demo Administrator')
})
