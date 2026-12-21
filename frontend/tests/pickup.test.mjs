import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canHandOverNow,
  handoverLabel,
  formatPickupCode,
  isCompleteCodeEnding,
  isCompletePickupCode,
  normalizeCodeEnding,
  normalizePickupCode,
  pickupCodeMessage,
} from '../src/lib/pickup-code.ts'

const CODE = 'ABCD1234EFGH5678JKMNPQRS'

function order(overrides = {}) {
  return {
    id: 1,
    branch_id: 1,
    branch: null,
    status: 'ready',
    status_version: 5,
    pickup_mode: 'asap',
    requested_pickup_at_utc: null,
    estimated_ready_at_utc: null,
    total_cents: 800,
    server_time_utc: '2026-11-19T10:00:00Z',
    created_at: '2026-11-19T09:00:00Z',
    customer: null,
    payment: { status: 'unpaid', amount_cents: 800, paid_at_utc: null, recorded_by: null },
    items: [],
    completed_at_utc: null,
    completed_by: null,
    ...overrides,
  }
}

test('normalizes a manually typed pickup code without changing valid characters', () => {
  assert.equal(normalizePickupCode('abcd 1234-efgh 5678 jkmn pqrs'), CODE)
  assert.equal(normalizePickupCode('  abcd1234efgh5678jkmnpqrs  '), CODE)
})

test('maps the visually ambiguous O, I and L characters to their safe digits', () => {
  assert.equal(normalizePickupCode('OIL'), '011')
  assert.equal(normalizePickupCode('oil'), '011')
})

test('truncates input to the 24-character code length', () => {
  assert.equal(normalizePickupCode(CODE + '9999'), CODE)
  assert.equal(normalizePickupCode(CODE).length, 24)
})

test('accepts only complete codes built from the server alphabet', () => {
  assert.equal(isCompletePickupCode(CODE), true)
  assert.equal(isCompletePickupCode(formatPickupCode(CODE)), true)
  assert.equal(isCompletePickupCode('ABCD1234'), false)
  assert.equal(isCompletePickupCode(''), false)
  assert.equal(isCompletePickupCode('ABCD1234EFGH5678JKMNPQRU'), false)
})

test('the last 4 characters of a code are typed and checked like the full code', () => {
  assert.equal(normalizeCodeEnding(' p-q r s '), 'PQRS')
  assert.equal(normalizeCodeEnding('o1l9'), '0119')
  assert.equal(isCompleteCodeEnding(CODE.slice(-4)), true)
  assert.equal(isCompleteCodeEnding('pqrs'), true)
  assert.equal(isCompleteCodeEnding('PQR'), false)
  assert.equal(isCompleteCodeEnding('PQRU'), false, 'U is not in the code alphabet.')
})

test('formats the code in readable groups of four', () => {
  assert.equal(formatPickupCode(CODE), 'ABCD 1234 EFGH 5678 JKMN PQRS')
  assert.equal(formatPickupCode('abcd1234efgh5678jkmnpqrs'), 'ABCD 1234 EFGH 5678 JKMN PQRS')
})

test('a checked code hands a ready order over in one step, paid or not', () => {
  assert.equal(canHandOverNow(order()), true)
  assert.equal(canHandOverNow(order({ payment: { status: 'paid' } })), true)
  assert.equal(canHandOverNow(order({ status: 'preparing' })), false)
  assert.equal(canHandOverNow(order({ status: 'completed', payment: { status: 'paid' } })), false)
  assert.equal(canHandOverNow(order({ payment: null })), false, 'an order without a payment record cannot be charged')
})

test('the handover button names the amount it takes', () => {
  const euro = (cents) => `€${(cents / 100).toFixed(2)}`
  assert.equal(handoverLabel(order({ total_cents: 1250, payment: { status: 'unpaid', amount_cents: 1250 } }), euro), 'Take €12.50 & hand over')
  assert.equal(handoverLabel(order({ payment: { status: 'paid', amount_cents: 1250 } }), euro), 'Hand over order')
})

test('explains why a pickup code is shown, used or unavailable', () => {
  const base = { order_id: 1, status: 'ready', available: true, used: false, code: CODE, message: null }
  assert.match(pickupCodeMessage(base), /Show this code/)
  assert.match(pickupCodeMessage({ ...base, available: false, used: true, code: null }), /used for the completed handover/i)
  assert.match(pickupCodeMessage({ ...base, available: false, used: false, status: 'completed', code: null }), /no longer active/i)
  assert.match(pickupCodeMessage({ ...base, available: false, code: null, message: 'Not eligible.' }), /Not eligible/)
  assert.match(pickupCodeMessage(null), /Loading/)
})
