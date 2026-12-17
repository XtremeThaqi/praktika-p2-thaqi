import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createWakeTracker, WAKE_NOTICE_AFTER_MS } from '../src/lib/server-wake.ts'

function setup() {
  const timers = new Map()
  let id = 0
  const tracker = createWakeTracker({
    set: (run, ms) => { id += 1; timers.set(id, { run, ms }); return id },
    clear: (timer) => { timers.delete(timer) },
  })
  const seen = []
  tracker.subscribe((waking) => seen.push(waking))
  return { tracker, seen, timers, wait: () => { for (const [key, timer] of [...timers]) { timers.delete(key); timer.run() } } }
}

test('a normal answer never shows the notice', () => {
  const { tracker, seen, timers } = setup()
  const done = tracker.begin()
  assert.equal([...timers.values()][0].ms, WAKE_NOTICE_AFTER_MS)
  done()
  assert.deepEqual(seen, [])
  assert.equal(timers.size, 0)
})

test('a long wait shows the notice once, and the first answer hides it', () => {
  const { tracker, seen, wait } = setup()
  const first = tracker.begin()
  const second = tracker.begin()
  wait()
  assert.equal(tracker.isWaking(), true)
  first()
  first()
  second()
  assert.deepEqual(seen, [true, false])
})

test('the live site sends the API, sign-in and photos to one server, and everything else to the app', () => {
  const { rewrites } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  const origins = new Set(rewrites.slice(0, 3).map((rule) => new URL(rule.destination.replace(':path*', '')).origin))
  assert.deepEqual(rewrites.map((rule) => rule.source), ['/api/:path*', '/sanctum/:path*', '/storage/:path*', '/:path*'])
  assert.equal(origins.size, 1)
  assert.equal(rewrites.at(-1).destination, '/index.html')
})
