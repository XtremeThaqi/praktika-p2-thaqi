import assert from 'node:assert/strict'
import test from 'node:test'
import { attentionSummary, clockTime, openLabel, overviewTiles, pickupWhen, workspaceLinks } from '../src/lib/branch-overview.ts'

const counts = (overrides = {}) => ({ waiting: 0, accepted: 0, preparing: 0, ready: 0, late: 0, completed_today: 0, ...overrides })
const pickup = (overrides = {}) => ({ id: 7, status: 'preparing', customer_name: 'Arta', pickup_mode: 'asap', requested_pickup_at_utc: null, estimated_ready_at_utc: null, ready_at_utc: null, item_count: 2, late: false, ...overrides })

test('the tiles show waiting, in the kitchen, ready, late and collected, emphasising only what needs someone', () => {
  const tiles = overviewTiles(counts({ waiting: 2, accepted: 1, preparing: 3, ready: 1, late: 1, completed_today: 9 }))
  assert.deepEqual(tiles.map((tile) => [tile.label, tile.value]), [['Waiting to accept', 2], ['In the kitchen', 4], ['Ready for pickup', 1], ['Late', 1], ['Collected today', 9]])
  assert.deepEqual(tiles.filter((tile) => tile.emphasis).map((tile) => tile.key), ['waiting', 'late'])
  assert.equal(tiles[1].detail, '1 not started · 3 preparing')
  assert.deepEqual(overviewTiles(counts()).filter((tile) => tile.emphasis), [])
})

test('the summary says what needs doing, in order of urgency', () => {
  assert.equal(attentionSummary(counts({ waiting: 1, late: 2, ready: 3 })), '1 order waiting to be accepted, 2 orders running late, 3 orders ready at the counter.')
  assert.equal(attentionSummary(counts({ late: 1 })), '1 order running late.')
  assert.equal(attentionSummary(counts()), 'Nothing needs you right now.')
  assert.match(attentionSummary(counts({ preparing: 2 })), /kitchen is working/)
})

test('pickup times are shown in the branch timezone', () => {
  assert.equal(clockTime('2026-11-19T09:40:00Z', 'Europe/Belgrade'), '10:40')
  assert.equal(clockTime(null, 'Europe/Belgrade'), null)
  assert.equal(clockTime('not a date', 'Europe/Belgrade'), null)
  assert.equal(pickupWhen(pickup({ estimated_ready_at_utc: '2026-11-19T09:40:00Z' }), 'Europe/Belgrade'), 'Due 10:40')
  assert.equal(pickupWhen(pickup({ estimated_ready_at_utc: '2026-11-19T09:40:00Z', late: true }), 'Europe/Belgrade'), 'Was due 10:40')
  // When it actually became ready, never the estimate.
  assert.equal(pickupWhen(pickup({ status: 'ready', estimated_ready_at_utc: '2026-11-19T09:40:00Z', ready_at_utc: '2026-11-19T09:52:00Z' }), 'Europe/Belgrade'), 'Ready since 10:52')
  assert.equal(pickupWhen(pickup({ status: 'ready', estimated_ready_at_utc: '2026-11-19T09:40:00Z' }), 'Europe/Belgrade'), 'Ready')
  assert.equal(pickupWhen(pickup({ requested_pickup_at_utc: '2026-11-19T11:00:00Z' }), 'Europe/Belgrade'), 'Asked for 12:00')
  assert.equal(pickupWhen(pickup(), 'Europe/Belgrade'), 'As soon as possible')
})

test('a time from another day carries its date, judged in the branch timezone', () => {
  const now = '2026-11-19T09:00:00Z' // 10:00 in Belgrade
  assert.equal(clockTime('2026-11-19T22:30:00Z', 'Europe/Belgrade', now), '23:30', 'Later the same local day shows the time only.')
  assert.equal(clockTime('2026-11-18T23:30:00Z', 'Europe/Belgrade', now), '00:30', 'Just after local midnight is still today.')
  assert.equal(clockTime('2026-11-17T18:37:00Z', 'Europe/Belgrade', now), '17 Nov, 19:37')
  assert.equal(pickupWhen(pickup({ estimated_ready_at_utc: '2026-11-17T18:37:00Z', late: true }), 'Europe/Belgrade', now), 'Was due 17 Nov, 19:37')
})

test('every workspace is linked; kitchen and pickup only for people who hold that role', () => {
  const managerOnly = workspaceLinks(4, { kitchen: false, pickup: false })
  assert.deepEqual(managerOnly.map((link) => link.label), ['Orders', 'Kitchen', 'Pickup counter', 'Menu', 'Staff', 'Hours and pickup', 'Reports'])
  assert.deepEqual(managerOnly.filter((link) => !link.to).map((link) => link.label), ['Kitchen', 'Pickup counter'])
  assert.match(managerOnly[1].unavailable, /kitchen staff/)
  const admin = workspaceLinks(4, { kitchen: true, pickup: true })
  assert.equal(admin[1].to, '/kitchen/branches/4/orders')
  assert.equal(admin[2].to, '/pickup/branches/4')
  assert.equal(admin[6].to, '/manage/branches/4/reports')
})

test('the open label never claims a suspended branch is open', () => {
  const branch = { id: 1, name: 'Qendra', restaurant_name: 'Demo', status: 'active', timezone: 'Europe/Belgrade', accepts_orders: true, open_now: true }
  assert.equal(openLabel(branch).text, 'Open now')
  assert.equal(openLabel({ ...branch, open_now: false }).text, 'Closed now')
  assert.equal(openLabel({ ...branch, open_now: null }).text, 'Hours not set')
  assert.equal(openLabel({ ...branch, accepts_orders: false }).text, 'Not taking orders')
  assert.equal(openLabel({ ...branch, status: 'suspended' }).text, 'Suspended')
})
