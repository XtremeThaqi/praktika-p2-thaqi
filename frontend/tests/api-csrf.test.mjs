import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'

test('API helper derives the local API host from the browser hostname when no override is configured', () => {
  const source = fs.readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8')
  assert.match(source, /window\.location\.protocol\}\/\/\$\{window\.location\.hostname\}:8000/)
})

test('CSRF initialization is shared while concurrent callers are waiting', () => {
  const source = fs.readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8')
  assert.match(source, /csrfRequest \?\?= csrf\(\)\.finally/)
})

// A small stand-in for the browser and for Laravel Sanctum: the "server" keeps one
// CSRF token per session, /sanctum/csrf-cookie copies it into the XSRF-TOKEN cookie,
// and a state-changing request whose X-XSRF-TOKEN differs is refused with 419.
const browser = { cookie: '' }
globalThis.window = { location: { protocol: 'http:', hostname: 'localhost' }, dispatchEvent: () => true }
globalThis.document = { get cookie() { return browser.cookie } }

let serverToken = ''
let tokens = 0
let calls = []
let alwaysMismatch = false
const setXsrfCookie = (token) => { browser.cookie = `XSRF-TOKEN=${encodeURIComponent(token)}` }
/** What happens when the nightly demo reset or an expiry drops the server's session. */
function serverForgetsSession() { serverToken = `server-token-${++tokens}` }

globalThis.fetch = async (url, init = {}) => {
  const path = new URL(url).pathname
  const method = init.method ?? 'GET'
  const sent = new Headers(init.headers).get('X-XSRF-TOKEN')
  calls.push({ method, path, token: sent, body: init.body, idempotencyKey: new Headers(init.headers).get('Idempotency-Key') })
  if (path === '/sanctum/csrf-cookie') { setXsrfCookie(serverToken); return new Response(null, { status: 204 }) }
  if (method !== 'GET' && (alwaysMismatch || sent !== serverToken)) return Response.json({ message: 'CSRF token mismatch.' }, { status: 419 })
  if (path === '/api/auth/logout') return new Response(null, { status: 204 })
  if (path === '/api/orders') return Response.json({ data: { id: 7 } }, { status: 201 })
  return Response.json({ data: { id: 1, name: 'Demo', email: 'demo@demo.sofra.invalid', is_platform_admin: false, memberships: [] } })
}

const api = await import('../src/lib/api.ts')

/** The browser still holds a token from a session the server has since dropped. */
function staleCookie() {
  serverForgetsSession()
  setXsrfCookie('stale-token')
  calls = []
  alwaysMismatch = false
}
const steps = () => calls.map(({ method, path }) => `${method} ${path}`)

for (const [name, run, path] of [
  ['sign-in', () => api.login('demo@demo.sofra.invalid', 'a-long-password'), '/api/auth/login'],
  ['demo sign-in', () => api.demoLogin('kitchen'), '/api/auth/demo-login'],
  ['registration', () => api.register('Demo', 'demo@demo.sofra.invalid', 'a-long-password', 'a-long-password'), '/api/auth/register'],
  ['sign-out', () => api.logout(), '/api/auth/logout'],
]) {
  test(`${name} fetches a fresh CSRF cookie even when an XSRF-TOKEN cookie already exists`, async () => {
    staleCookie()
    await run()
    assert.deepEqual(steps(), ['GET /sanctum/csrf-cookie', `POST ${path}`])
    assert.equal(calls[1].token, serverToken)
  })
}

test('switching demo roles several times in one browser never sends a stale token', async () => {
  staleCookie()
  for (const role of ['customer', 'kitchen', 'pickup', 'manager']) {
    await api.demoLogin(role)
    await api.logout()
    serverForgetsSession()
  }
  assert.equal(calls.filter((call) => call.method === 'POST' && call.token !== null).length, 8)
  assert.ok(!calls.some((call) => call.path !== '/sanctum/csrf-cookie' && call.method === 'POST' && call.token === 'stale-token'))
})

test('a state-changing request refused with 419 fetches a fresh CSRF cookie and is sent once more', async () => {
  staleCookie()
  const profile = await api.updateProfile('Demo')
  assert.equal(profile.name, 'Demo')
  assert.deepEqual(steps(), ['PATCH /api/auth/profile', 'GET /sanctum/csrf-cookie', 'PATCH /api/auth/profile'])
  assert.equal(calls[0].token, 'stale-token')
  assert.equal(calls[2].token, serverToken)
  assert.equal(calls[2].body, calls[0].body)
})

test('the retry keeps the same body and idempotency key, so an order is not placed twice', async () => {
  staleCookie()
  const input = { branch_id: 1, pickup_mode: 'asap', expected_total_cents: 900, lines: [{ product_id: 3, choice_ids: [], quantity: 1 }] }
  // createOrder fetches a cookie itself; make that first one stale to force the 419 path.
  const realFetch = globalThis.fetch
  let first = true
  globalThis.fetch = async (url, init) => {
    const response = await realFetch(url, init)
    if (first && new URL(url).pathname === '/sanctum/csrf-cookie') { first = false; setXsrfCookie('stale-token') }
    return response
  }
  try { await api.createOrder(input, 'key-123') } finally { globalThis.fetch = realFetch }
  const orders = calls.filter((call) => call.path === '/api/orders')
  assert.equal(orders.length, 2)
  assert.deepEqual(orders.map((call) => call.idempotencyKey), ['key-123', 'key-123'])
  assert.equal(orders[0].body, orders[1].body)
})

test('a second 419 is not retried again and gives a clear session-expired message', async () => {
  staleCookie()
  alwaysMismatch = true
  await assert.rejects(api.updateProfile('Demo'), (error) => {
    assert.ok(error instanceof api.ApiError)
    assert.equal(error.status, 419)
    assert.equal(error.message, 'Your session expired. Please try again.')
    return true
  })
  assert.deepEqual(steps(), ['PATCH /api/auth/profile', 'GET /sanctum/csrf-cookie', 'PATCH /api/auth/profile'])
})

test('other errors are not retried', async () => {
  staleCookie()
  setXsrfCookie(serverToken)
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => { calls.push({ method: init?.method ?? 'GET', path: new URL(url).pathname }); return Response.json({ message: 'The name field is required.', errors: { name: ['The name field is required.'] } }, { status: 422 }) }
  try { await assert.rejects(api.updateProfile(''), (error) => error.status === 422) } finally { globalThis.fetch = realFetch }
  assert.deepEqual(steps(), ['PATCH /api/auth/profile'])
})

test('reads are never retried for CSRF', async () => {
  staleCookie()
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => { calls.push({ method: init?.method ?? 'GET', path: new URL(url).pathname }); return Response.json({ message: 'Odd.' }, { status: 419 }) }
  try { await assert.rejects(api.me(), (error) => error.status === 419) } finally { globalThis.fetch = realFetch }
  assert.deepEqual(steps(), ['GET /api/auth/me'])
})
