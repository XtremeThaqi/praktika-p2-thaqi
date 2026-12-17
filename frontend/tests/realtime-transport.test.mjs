import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { enabledTransportsFor } from '../src/lib/realtime-state.ts'

const loaded = createRequire(import.meta.url)('pusher-js')
const Pusher = loaded.Pusher ?? loaded.default ?? loaded

/** The first socket URL pusher-js opens with these settings, or null when it has no usable transport. */
function firstSocketUrl(scheme, enabledTransports) {
  return new Promise((resolve) => {
    const urls = []
    const original = Pusher.Runtime.createWebSocket
    Pusher.Runtime.createWebSocket = (url) => {
      urls.push(url)
      return { close() {}, send() {} }
    }
    const client = new Pusher('test-key', {
      cluster: '', wsHost: 'live.example.invalid', wsPort: 443, wssPort: 443,
      forceTLS: scheme === 'https', enabledTransports, enableStats: false,
    })
    setTimeout(() => {
      client.disconnect()
      Pusher.Runtime.createWebSocket = original
      resolve(urls[0] ?? null)
    }, 50)
  })
}

test('over HTTPS pusher-js opens an encrypted socket with the transports Sofra enables', async () => {
  const url = await firstSocketUrl('https', enabledTransportsFor('https'))
  assert.match(url ?? 'no socket was opened', /^wss:\/\/live\.example\.invalid/)
})

test('listing only wss leaves pusher-js without a transport, which is why ws is listed too', async () => {
  assert.equal(await firstSocketUrl('https', ['wss']), null)
})

test('local HTTP keeps the plain socket', async () => {
  const url = await firstSocketUrl('http', enabledTransportsFor('http'))
  assert.match(url ?? 'no socket was opened', /^ws:\/\/live\.example\.invalid/)
})
