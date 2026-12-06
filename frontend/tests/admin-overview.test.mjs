import assert from 'node:assert/strict'
import test from 'node:test'
import { adminAttention, overviewGroups } from '../src/lib/admin-overview.ts'

const data = (overrides = {}) => ({
  restaurants: { pending: 2, approved: 5, suspended: 1, rejected: 0, total: 8 },
  branches: { active: 7, suspended: 1, total: 8 },
  categories: { active: 5, inactive: 1 },
  users: { total: 20, administrators: 1, staff: 6, customers: 13, managers: 2, suspended: 1 },
  orders: { live: 4, waiting: 1, last_24_hours: 9 },
  server_time_utc: '2026-12-06T12:00:00Z',
  ...overrides,
})

test('every group links to the admin screen that manages it', () => {
  const groups = overviewGroups(data())
  assert.deepEqual(groups.map((group) => [group.title, group.to]), [
    ['Restaurants', '/admin/restaurants'], ['Branches', '/admin/restaurants'], ['Orders', '/admin/restaurants'], ['User accounts', '/admin/users'], ['Restaurant types', '/admin/categories'],
  ])
})

test('the figures are the counts, unchanged', () => {
  const [restaurants, branches, orders, users, types] = overviewGroups(data())
  assert.deepEqual([restaurants.headline.value, ...restaurants.figures.map((f) => f.value)], [2, 5, 1, 0, 8])
  assert.deepEqual([branches.headline.value, ...branches.figures.map((f) => f.value)], [7, 1, 8])
  assert.deepEqual([orders.headline.value, ...orders.figures.map((f) => f.value)], [4, 1, 9])
  assert.deepEqual([users.headline.value, ...users.figures.map((f) => f.value)], [20, 13, 6, 2, 1, 1])
  assert.deepEqual([types.headline.value, ...types.figures.map((f) => f.value)], [5, 1])
})

test('only pending restaurants and suspended accounts draw attention, and only when there are some', () => {
  const flagged = (d) => overviewGroups(d).flatMap((group) => [group.headline, ...group.figures]).filter((figure) => figure.attention).map((figure) => figure.label)
  assert.deepEqual(flagged(data()), ['Waiting for approval', 'Suspended'])
  assert.deepEqual(flagged(data({ restaurants: { pending: 0, approved: 1, suspended: 0, rejected: 0, total: 1 }, users: { total: 1, administrators: 1, staff: 0, customers: 0, managers: 0, suspended: 0 } })), [])
})

test('the header says how many restaurants wait for approval', () => {
  assert.equal(adminAttention(data()), '2 restaurants are waiting for approval.')
  assert.equal(adminAttention(data({ restaurants: { pending: 1, approved: 0, suspended: 0, rejected: 0, total: 1 } })), '1 restaurant is waiting for approval.')
  assert.equal(adminAttention(data({ restaurants: { pending: 0, approved: 0, suspended: 0, rejected: 0, total: 0 } })), 'No restaurants are waiting for approval.')
})
