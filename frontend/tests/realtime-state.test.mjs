import assert from 'node:assert/strict'
import test from 'node:test'
import {
  connectionDescription,
  connectionLabel,
  connectionStateForTransport,
  createLatestRequestGuard,
  createSubscriptionHub,
} from '../src/lib/realtime-state.ts'

test('maps transport and app connection states to readable labels', () => {
  assert.equal(connectionStateForTransport('connected'), 'connected')
  assert.equal(connectionStateForTransport('connecting'), 'reconnecting')
  assert.equal(connectionStateForTransport('reconnecting'), 'reconnecting')
  assert.equal(connectionStateForTransport('failed'), 'reconnecting')
  assert.equal(connectionStateForTransport('disconnected'), 'offline')
  assert.equal(connectionStateForTransport('something-new'), 'reconnecting')
  assert.equal(connectionLabel('connected'), 'Connected')
  assert.equal(connectionLabel('reconnecting'), 'Reconnecting')
  assert.equal(connectionLabel('offline'), 'Offline')
  assert.match(connectionDescription('offline'), /last loaded order state remains visible/)
})

test('only the newest API response may update displayed state', () => {
  const guard = createLatestRequestGuard()
  let displayed = 'pending'
  const older = guard.begin()
  const newer = guard.begin()

  if (guard.isCurrent(newer)) displayed = 'preparing'
  if (guard.isCurrent(older)) displayed = 'accepted'

  assert.equal(displayed, 'preparing')
  assert.equal(guard.isCurrent(newer), true)
  assert.equal(guard.isCurrent(older), false)
})

test('an unmounted page cannot apply a late response', () => {
  const guard = createLatestRequestGuard()
  const pending = guard.begin()
  guard.invalidate()
  assert.equal(guard.isCurrent(pending), false)
})

test('duplicate subscriptions share one transport channel and one stop', () => {
  let joins = 0
  let stops = 0
  const dispatchers = new Map()
  const subscribe = createSubscriptionHub((key, dispatch) => {
    joins += 1
    dispatchers.set(key, dispatch)
    return () => { stops += 1 }
  })

  const first = []
  const second = []
  const releaseFirst = subscribe('orders.7', (payload) => first.push(payload))
  const releaseSecond = subscribe('orders.7', (payload) => second.push(payload))

  assert.equal(joins, 1)
  dispatchers.get('orders.7')({ order_id: 7, status: 'preparing' })
  assert.deepEqual(first, [{ order_id: 7, status: 'preparing' }])
  assert.deepEqual(second, [{ order_id: 7, status: 'preparing' }])

  releaseFirst()
  releaseFirst()
  assert.equal(stops, 0)
  releaseSecond()
  assert.equal(stops, 1)
  releaseSecond()
  assert.equal(stops, 1)
})
