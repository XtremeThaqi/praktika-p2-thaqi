import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BROADCAST_AUTHORIZATION_PATH,
  createChannelAuthorizer,
  isChannelAuthorizationData,
} from '../src/lib/realtime-auth.ts'

test('broadcasting authorization path is relative so the request helper owns the API base', () => {
  assert.equal(BROADCAST_AUTHORIZATION_PATH, '/api/broadcasting/auth')
  assert.ok(BROADCAST_AUTHORIZATION_PATH.startsWith('/'))
  assert.equal(BROADCAST_AUTHORIZATION_PATH.includes('://'), false)
})

test('channel authorizer forwards the channel name and socket id to the poster', async () => {
  const calls = []
  const authorizer = createChannelAuthorizer(async (request) => {
    calls.push(request)
    return { auth: 'signed-value' }
  })({ name: 'orders.19' })

  const data = await new Promise((resolve, reject) => {
    authorizer.authorize('1234.5678', (error, payload) => (error ? reject(error) : resolve(payload)))
  })

  assert.deepEqual(calls, [{ socket_id: '1234.5678', channel_name: 'orders.19' }])
  assert.deepEqual(data, { auth: 'signed-value' })
})

test('channel authorizer rejects instead of accepting an invalid authorization payload', async () => {
  const authorizer = createChannelAuthorizer(async () => ({ auth: '   ' }))({ name: 'orders.19' })

  const error = await new Promise((resolve) => {
    authorizer.authorize('1234.5678', (cause) => resolve(cause))
  })

  assert.ok(error instanceof Error)
  assert.match(error.message, /invalid/i)
})

test('authorization payload validation requires a non-empty auth signature', () => {
  assert.equal(isChannelAuthorizationData({ auth: 'abc' }), true)
  assert.equal(isChannelAuthorizationData({ auth: '' }), false)
  assert.equal(isChannelAuthorizationData({}), false)
  assert.equal(isChannelAuthorizationData(null), false)
})
