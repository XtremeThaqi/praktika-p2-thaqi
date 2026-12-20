import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// A browser stand-in, so the real API helpers can be called.
const calls = []
globalThis.window = { location: { protocol: 'http:', hostname: 'localhost' }, dispatchEvent: () => true }
globalThis.document = { cookie: 'XSRF-TOKEN=token' }
globalThis.fetch = async (url, init = {}) => {
  calls.push({ path: new URL(url).pathname, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
  return Response.json({ data: { id: 7, estimated_ready_at_utc: '2026-11-19T10:45:00Z' } })
}
const { orderManagement } = await import('../src/lib/order-management.ts')
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('the kitchen changes the ready time on its own route, with the time and a reason', async () => {
  calls.length = 0
  const order = await orderManagement.kitchenUpdateEstimatedReady(3, 7, '2026-11-19T10:45:00Z', 'Oven is running behind')
  assert.equal(order.id, 7)
  assert.deepEqual(calls, [{
    path: '/api/kitchen/branches/3/orders/7/estimated-ready-at',
    method: 'PATCH',
    body: { estimated_ready_at: '2026-11-19T10:45:00Z', reason: 'Oven is running behind' },
  }])
})

test('the manager keeps its own route for the same change', async () => {
  calls.length = 0
  await orderManagement.updateEstimatedReady(3, 7, '2026-11-19T10:45:00Z', 'Oven is running behind')
  assert.equal(calls[0].path, '/api/manage/branches/3/orders/7/estimated-ready-at')
})

test('every kitchen ticket that can still move offers "Change ready time", and the dialog asks for a reason', () => {
  const ticket = source('components/KitchenTicket.tsx')
  assert.match(ticket, /order\.status === 'accepted' \|\| order\.status === 'preparing'\) && <button[^>]*onClick=\{onChangeTime\}>Change ready time/)
  const page = source('pages/KitchenOrdersPage.tsx')
  assert.match(page, /<OrderDeadlineDialog[\s\S]*?requiresReason[\s\S]*?onConfirm=\{changeReadyTime\}/)
  assert.match(page, /orderManagement\.kitchenUpdateEstimatedReady\(id, timeFor\.id, estimatedReadyAt, reason \?\? ''\)/)
})

test('manager and kitchen suggest a time from the longest dish, not a fixed branch default', () => {
  for (const path of ['pages/ManagerOrdersPage.tsx', 'pages/KitchenOrdersPage.tsx']) {
    const page = source(path)
    assert.match(page, /suggestedPrepMinutes\(/, path)
    assert.doesNotMatch(page, /default_prep_minutes \?\? 20/, path)
  }
})
