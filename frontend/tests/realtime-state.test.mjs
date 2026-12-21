import assert from 'node:assert/strict'
import test from 'node:test'
import {
  connectionDescription,
  connectionLabel,
  connectionStateForTransport,
  createLatestRequestGuard,
  createSubscriptionHub,
  didReconnect,
  isStaleOrderEvent,
  pollWhileVisible,
  STAFF_ORDERS_POLL_MS,
} from '../src/lib/realtime-state.ts'

test('maps transport and app connection states to readable labels', () => {
  assert.equal(connectionStateForTransport('connected'), 'connected')
  assert.equal(connectionStateForTransport('connecting'), 'reconnecting')
  assert.equal(connectionStateForTransport('reconnecting'), 'reconnecting')
  assert.equal(connectionStateForTransport('failed'), 'reconnecting')
  assert.equal(connectionStateForTransport('disconnected'), 'offline')
  assert.equal(connectionStateForTransport('something-new'), 'reconnecting')
  assert.equal(connectionLabel('connected'), 'Live')
  assert.equal(connectionLabel('reconnecting'), 'Reconnecting…')
  assert.equal(connectionLabel('offline'), 'Offline')
  assert.equal(connectionDescription('offline'), 'Connection lost. Orders refresh every minute.')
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

test('reconnect refreshes authoritative state only on a transition to connected', () => {
  let previous = null
  let refreshes = 0
  const onConnectionChange = (state) => {
    if (didReconnect(previous, state)) refreshes += 1
    previous = state
  }

  onConnectionChange('reconnecting')
  onConnectionChange('offline')
  onConnectionChange('reconnecting')
  assert.equal(refreshes, 0)

  onConnectionChange('connected')
  assert.equal(refreshes, 1)

  onConnectionChange('connected')
  onConnectionChange('reconnecting')
  onConnectionChange('offline')
  onConnectionChange('connected')
  assert.equal(refreshes, 2)

  assert.equal(didReconnect(null, 'connected'), false)
  assert.equal(didReconnect('connected', 'connected'), false)
  assert.equal(didReconnect('connected', 'offline'), false)
  assert.equal(didReconnect('offline', 'connected'), true)
  assert.equal(didReconnect('reconnecting', 'connected'), true)
  assert.equal(didReconnect('unconfigured', 'connected'), true)
})

test('only an older status version is stale; same-version changes still refresh', () => {
  assert.equal(isStaleOrderEvent(5, 4), true)
  assert.equal(isStaleOrderEvent(5, 5), false)
  assert.equal(isStaleOrderEvent(5, 6), false)

  let latest = 5
  let refreshes = 0
  const onEvent = (event) => {
    if (isStaleOrderEvent(latest, event.status_version)) return
    latest = Math.max(latest, event.status_version)
    refreshes += 1
  }

  onEvent({ status_version: 4, change_type: 'ready' })
  assert.equal(refreshes, 0)

  // Deadline and item changes keep the current status_version.
  onEvent({ status_version: 5, change_type: 'deadline_changed' })
  assert.equal(refreshes, 1)

  onEvent({ status_version: 6, change_type: 'completed' })
  assert.equal(refreshes, 2)

  // A duplicate event refreshes again; the API read stays authoritative.
  onEvent({ status_version: 6, change_type: 'completed' })
  assert.equal(refreshes, 3)
})

test('a reconnect refresh cannot be overwritten by an older response', () => {
  const guard = createLatestRequestGuard()
  const olderInitialLoad = guard.begin()
  const reconnectRefresh = guard.begin()
  let displayed = 'stale saved state'

  if (guard.isCurrent(reconnectRefresh)) displayed = 'authoritative ready state'
  if (guard.isCurrent(olderInitialLoad)) displayed = 'older preparing state'

  assert.equal(displayed, 'authoritative ready state')
  assert.equal(guard.isCurrent(olderInitialLoad), false)
})

test('the same listener subscribed twice receives one event and one stop', () => {
  let joins = 0
  let stops = 0
  const dispatchers = new Map()
  const subscribe = createSubscriptionHub((key, dispatch) => {
    joins += 1
    dispatchers.set(key, dispatch)
    return () => { stops += 1 }
  })
  const calls = []
  const listener = (payload) => calls.push(payload)

  const releaseFirst = subscribe('orders.9', listener)
  const releaseSecond = subscribe('orders.9', listener)

  assert.equal(joins, 1)
  dispatchers.get('orders.9')({ order_id: 9, status: 'ready' })
  assert.deepEqual(calls, [{ order_id: 9, status: 'ready' }])

  releaseFirst()
  assert.equal(stops, 0)
  releaseSecond()
  assert.equal(stops, 1)
})

test('staff screens re-check every minute only while the tab is visible', () => {
  const listeners = new Set()
  const source = {
    visibilityState: 'visible',
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  }
  let tick = null
  let interval = 0
  let cleared = false
  const timers = {
    setInterval: (callback, ms) => { tick = callback; interval = ms; return 7 },
    clearInterval: (id) => { cleared = id === 7 },
  }
  let checks = 0

  const stop = pollWhileVisible(() => { checks += 1 }, STAFF_ORDERS_POLL_MS, source, timers)
  assert.equal(interval, 60_000)
  assert.equal(checks, 0, 'no extra load on start; the page loads itself')

  tick()
  assert.equal(checks, 1)

  source.visibilityState = 'hidden'
  tick()
  listeners.forEach((listener) => listener())
  assert.equal(checks, 1, 'a hidden tab does no work')

  source.visibilityState = 'visible'
  listeners.forEach((listener) => listener())
  assert.equal(checks, 2, 'coming back re-checks at once')

  stop()
  assert.equal(listeners.size, 0)
  assert.equal(cleared, true)
})
