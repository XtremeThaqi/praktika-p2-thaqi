import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canConfirmPickupHandover,
  canRecordPickupPayment,
  formatPickupCode,
  isCompletePickupCode,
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

test('formats the code in readable groups of four', () => {
  assert.equal(formatPickupCode(CODE), 'ABCD 1234 EFGH 5678 JKMN PQRS')
  assert.equal(formatPickupCode('abcd1234efgh5678jkmnpqrs'), 'ABCD 1234 EFGH 5678 JKMN PQRS')
})

test('records payment only for a ready unpaid order', () => {
  assert.equal(canRecordPickupPayment(order()), true)
  assert.equal(canRecordPickupPayment(order({ payment: { status: 'paid' } })), false)
  assert.equal(canRecordPickupPayment(order({ status: 'preparing' })), false)
  assert.equal(canRecordPickupPayment(order({ payment: null })), false)
})

test('allows handover only for a ready paid order', () => {
  assert.equal(canConfirmPickupHandover(order({ payment: { status: 'paid' } })), true)
  assert.equal(canConfirmPickupHandover(order()), false)
  assert.equal(canConfirmPickupHandover(order({ status: 'completed', payment: { status: 'paid' } })), false)
})

test('explains why a pickup code is shown, used or unavailable', () => {
  const base = { order_id: 1, status: 'ready', available: true, used: false, code: CODE, message: null }
  assert.match(pickupCodeMessage(base), /Show this code/)
  assert.match(pickupCodeMessage({ ...base, available: false, used: true, code: null }), /used for the completed handover/i)
  assert.match(pickupCodeMessage({ ...base, available: false, used: false, status: 'completed', code: null }), /no longer active/i)
  assert.match(pickupCodeMessage({ ...base, available: false, code: null, message: 'Not eligible.' }), /Not eligible/)
  assert.match(pickupCodeMessage(null), /Loading/)
})
