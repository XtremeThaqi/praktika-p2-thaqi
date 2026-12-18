import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPending, createDeferredQueue, deferredFailureMessage } from '../src/lib/deferred-actions.ts'

/** Fake timers: time moves only when the test says so. */
function fakeTimers() {
  let now = 0
  let next = 1
  const pending = new Map()
  return {
    timers: {
      now: () => now,
      setTimeout: (callback, ms) => { const id = next++; pending.set(id, { at: now + ms, callback }); return id },
      clearTimeout: (id) => { pending.delete(id) },
    },
    advance(ms) {
      now += ms
      for (const [id, entry] of [...pending].sort((a, b) => a[1].at - b[1].at)) {
        if (entry.at <= now) { pending.delete(id); entry.callback() }
      }
    },
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function harness() {
  const clock = fakeTimers()
  const sent = []
  const settled = []
  let latest = []
  const queue = createDeferredQueue({
    delayMs: 5000,
    timers: clock.timers,
    onChange: (pending) => { latest = pending },
    onSettled: (action, error) => { settled.push({ label: action.label, error }) },
  })
  const step = (key, group, label, fail = null) => queue.schedule({
    key, group, label, verb: label.toLowerCase(),
    apply: (order) => ({ ...order, status: label }),
    send: async (options) => { sent.push({ label, keepalive: options.keepalive }); if (fail) throw fail },
  })
  return { clock, sent, settled, queue, step, pending: () => latest }
}

test('a step waits five seconds before it is sent, then leaves the list', async () => {
  const h = harness()
  h.step('12', 'start', 'Started')
  assert.equal(h.pending().length, 1)
  assert.equal(h.pending()[0].state, 'waiting')
  h.clock.advance(4999)
  assert.deepEqual(h.sent, [])
  h.clock.advance(1)
  await settle()
  assert.deepEqual(h.sent, [{ label: 'Started', keepalive: false }])
  assert.deepEqual(h.settled, [{ label: 'Started', error: null }])
  assert.equal(h.pending().length, 0)
})

test('undo inside the window means nothing is ever sent', async () => {
  const h = harness()
  const id = h.step('12', 'start', 'Started')
  assert.equal(h.queue.undo(id), true)
  h.clock.advance(10_000)
  await settle()
  assert.deepEqual(h.sent, [])
  assert.equal(h.pending().length, 0)
  assert.equal(h.queue.undo(id), false, 'a second undo does nothing')
})

test('a step that is already being sent cannot be undone', async () => {
  const h = harness()
  const id = h.step('12', 'start', 'Started')
  h.clock.advance(5000)
  assert.equal(h.queue.undo(id), false)
  await settle()
  assert.equal(h.sent.length, 1)
})

test('a dependent step sends what it depends on first; same-kind steps stay undoable', async () => {
  const h = harness()
  h.step('12', 'start', 'Started')
  const lemonade = h.step('12', 'item', 'Lemonade done')
  await settle()
  assert.deepEqual(h.sent.map((entry) => entry.label), ['Started'], 'starting is sent as soon as an item depends on it')
  h.step('12', 'item', 'Burger done')
  await settle()
  assert.deepEqual(h.sent.map((entry) => entry.label), ['Started'], 'two items do not depend on each other')
  assert.equal(h.queue.undo(lemonade), true)
  h.step('12', 'ready', 'Packed & ready')
  await settle()
  assert.deepEqual(h.sent.map((entry) => entry.label), ['Started', 'Burger done'])
  h.step('13', 'start', 'Other order')
  await settle()
  assert.equal(h.sent.length, 2, 'another order is not affected')
})

test('a failed send is reported with its error and the change is dropped', async () => {
  const h = harness()
  const failure = Object.assign(new Error('This is switched off in the live demo, because everyone shares it.'), { status: 403, code: 'demo_restricted' })
  h.step('12', 'start', 'Started', failure)
  h.clock.advance(5000)
  await settle()
  assert.equal(h.settled[0].error, failure)
  assert.equal(h.pending().length, 0)
})

test('closing the page sends everything still waiting, with keepalive', async () => {
  const h = harness()
  h.step('12', 'start', 'Started')
  h.step('13', 'start', 'Other')
  await h.queue.dispose()
  assert.deepEqual(h.sent, [{ label: 'Started', keepalive: true }, { label: 'Other', keepalive: true }])
})

test('pending changes are applied on top of fresh data from the server', () => {
  const orders = [{ id: 12, status: 'accepted' }, { id: 13, status: 'accepted' }]
  const pending = [
    { key: '12', apply: (order) => ({ ...order, status: 'preparing' }) },
    { key: '12', apply: (order) => ({ ...order, note: 'second' }) },
  ]
  assert.deepEqual(applyPending(orders, pending), [{ id: 12, status: 'preparing', note: 'second' }, { id: 13, status: 'accepted' }])
  assert.equal(applyPending(orders, []), orders)
})

test('a failed step says which order, why, and that it was put back', () => {
  const demo = deferredFailureMessage('start order #12', { status: 403, code: 'demo_restricted', message: 'This is switched off in the live demo, because everyone shares it.' })
  assert.match(demo, /^The live demo did not allow this: couldn’t start order #12\./)
  assert.match(demo, /The order is back to how it was\.$/)
  assert.match(deferredFailureMessage('turn Arta’s access back on', { status: 500, message: 'Server error.' }, 'Their access'), /Their access is back to how it was\.$/)
  assert.match(deferredFailureMessage('accept order #4', { status: 409, message: 'Only pending orders can be accepted.' }), /^Couldn’t accept order #4: Only pending orders can be accepted\. The order is back to how it was\. The list now shows the latest state\.$/)
  assert.match(deferredFailureMessage('accept order #4', { status: 0, message: 'x' }), /server could not be reached/)
  assert.match(deferredFailureMessage('accept order #4', null), /The change could not be saved\./)
})
