import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCheckoutPayload,
  checkoutErrorGuidance,
  checkoutPayloadFingerprint,
  createIdempotencyKeyStore,
  extraFieldMessages,
  toCheckoutFailure,
} from '../src/lib/checkout.ts'

const branchId = 7

function line(overrides = {}) {
  return {
    id: 'line-1',
    branchId,
    productId: 121,
    choiceIds: [31, 32],
    quantity: 2,
    note: '  no onions  ',
    snapshot: {
      name: 'Lamb ragout',
      choiceNames: ['Regular', 'Extra lamb'],
      imageUrl: null,
      unitCents: 1830,
    },
    ...overrides,
  }
}

function quote(overrides = {}) {
  return {
    valid: true,
    subtotal_cents: 3660,
    lines: [{
      id: 'line-1',
      product_id: 121,
      quantity: 2,
      valid: true,
      reason: null,
      unit_price_cents: 1830,
      line_total_cents: 3660,
    }],
    ...overrides,
  }
}

function build(overrides = {}) {
  return buildCheckoutPayload({
    branchId,
    lines: [line()],
    quote: quote(),
    pickupMode: 'asap',
    ...overrides,
  })
}

test('builds the posted payload from the authoritative quote', () => {
  const cartLine = line()
  const result = build({ lines: [cartLine] })

  assert.equal(result.ok, true)
  assert.deepEqual(result.payload, {
    branch_id: 7,
    pickup_mode: 'asap',
    expected_total_cents: 3660,
    lines: [{ product_id: 121, choice_ids: [31, 32], quantity: 2, note: 'no onions' }],
  })
  assert.equal('scheduled_slot_start' in result.payload, false)

  // The submitted line is a copy; editing the cart afterwards cannot mutate it.
  assert.notEqual(result.payload.lines[0].choice_ids, cartLine.choiceIds)
  assert.equal(cartLine.note, '  no onions  ')
})

test('the quoted subtotal, not the local snapshot, sets the expected total', () => {
  const result = build({ quote: quote({ subtotal_cents: 3700 }) })
  assert.equal(result.ok, true)
  assert.equal(result.payload.expected_total_cents, 3700)
})

test('rejects invalid, missing and empty branch/cart information', () => {
  for (const invalidBranch of [0, -1, 1.5, Number.NaN, undefined, null]) {
    assert.deepEqual(build({ branchId: invalidBranch }), { ok: false, reason: 'empty-cart' })
  }
  assert.deepEqual(build({ lines: [] }), { ok: false, reason: 'empty-cart' })
})

test('requires a valid quote before building a payload', () => {
  assert.deepEqual(build({ quote: null }), { ok: false, reason: 'quote-missing' })
  assert.deepEqual(build({ quote: quote({ valid: false }) }), { ok: false, reason: 'quote-invalid' })
  assert.deepEqual(build({ quote: quote({ subtotal_cents: null }) }), { ok: false, reason: 'quote-invalid' })
  assert.deepEqual(build({ quote: quote({ subtotal_cents: -1 }) }), { ok: false, reason: 'quote-invalid' })
})

test('rejects quote mismatches for line count, identity, product and quantity', () => {
  const extra = {
    id: 'line-2', product_id: 122, quantity: 1, valid: true,
    reason: null, unit_price_cents: 640, line_total_cents: 640,
  }
  assert.deepEqual(build({ quote: quote({ lines: [...quote().lines, extra] }) }), { ok: false, reason: 'quote-mismatch' })

  for (const quotedLine of [
    { ...quote().lines[0], id: 'line-other' },
    { ...quote().lines[0], product_id: 999 },
    { ...quote().lines[0], quantity: 3 },
  ]) {
    assert.deepEqual(build({ quote: quote({ lines: [quotedLine] }) }), { ok: false, reason: 'quote-mismatch' })
  }

  const duplicate = line({ id: 'line-2', quantity: 1 })
  assert.deepEqual(
    build({ lines: [line(), duplicate], quote: quote({ lines: [quote().lines[0], { ...extra, id: 'line-2', quantity: 2 }] }) }),
    { ok: false, reason: 'quote-mismatch' },
  )
})

test('rejects invalid quoted lines and prices that no longer match the cart', () => {
  assert.deepEqual(build({ quote: quote({ lines: [{ ...quote().lines[0], valid: false }] }) }), { ok: false, reason: 'quote-invalid' })
  assert.deepEqual(build({ quote: quote({ lines: [{ ...quote().lines[0], unit_price_cents: null }] }) }), { ok: false, reason: 'quote-invalid' })
  assert.deepEqual(build({ quote: quote({ lines: [{ ...quote().lines[0], unit_price_cents: 1831 }] }) }), { ok: false, reason: 'prices-changed' })
})

test('normalizes blank notes to null and preserves explicit notes', () => {
  const blank = build({ lines: [line({ note: '   ' })] })
  assert.equal(blank.ok, true)
  assert.equal(blank.payload.lines[0].note, null)

  const explicit = build({ lines: [line({ note: '  No dairy, please  ' })] })
  assert.equal(explicit.ok, true)
  assert.equal(explicit.payload.lines[0].note, 'No dairy, please')
})

test('scheduled pickup requires a matching, available slot', () => {
  const startsAt = '2026-12-02T18:15:00Z'
  const selectedSlot = { starts_at: startsAt, ends_at: '2026-12-02T18:30:00Z', remaining: 2, available: true }

  assert.deepEqual(build({ pickupMode: 'scheduled' }), { ok: false, reason: 'slot-required' })
  assert.deepEqual(build({ pickupMode: 'scheduled', scheduledSlotStart: startsAt }), { ok: false, reason: 'slot-required' })
  assert.deepEqual(
    build({ pickupMode: 'scheduled', scheduledSlotStart: startsAt, selectedSlot: { ...selectedSlot, available: false } }),
    { ok: false, reason: 'slot-unavailable' },
  )
  assert.deepEqual(
    build({ pickupMode: 'scheduled', scheduledSlotStart: startsAt, selectedSlot: { ...selectedSlot, remaining: 0 } }),
    { ok: false, reason: 'slot-unavailable' },
  )
  assert.deepEqual(
    build({ pickupMode: 'scheduled', scheduledSlotStart: '2026-12-02T18:30:00Z', selectedSlot }),
    { ok: false, reason: 'slot-required' },
  )

  const scheduled = build({ pickupMode: 'scheduled', scheduledSlotStart: startsAt, selectedSlot })
  assert.equal(scheduled.ok, true)
  assert.equal(scheduled.payload.scheduled_slot_start, startsAt)

  // An ASAP payload never carries the scheduled field, even if a slot is selected.
  const asap = build({ scheduledSlotStart: startsAt, selectedSlot })
  assert.equal(asap.ok, true)
  assert.equal('scheduled_slot_start' in asap.payload, false)
})

test('fingerprints are stable for equal payloads and change with the request', () => {
  const payload = build().payload
  const sameFieldsDifferentOrder = {
    lines: payload.lines,
    expected_total_cents: payload.expected_total_cents,
    pickup_mode: payload.pickup_mode,
    branch_id: payload.branch_id,
    scheduled_slot_start: null,
  }
  assert.equal(checkoutPayloadFingerprint(payload), checkoutPayloadFingerprint(sameFieldsDifferentOrder))

  const fingerprint = checkoutPayloadFingerprint(payload)
  for (const changed of [
    { ...payload, branch_id: 8 },
    { ...payload, pickup_mode: 'scheduled', scheduled_slot_start: '2026-12-02T18:15:00Z' },
    { ...payload, expected_total_cents: 3661 },
    { ...payload, lines: [{ ...payload.lines[0], quantity: 3 }] },
    { ...payload, lines: [{ ...payload.lines[0], note: null }] },
    { ...payload, lines: [{ ...payload.lines[0], choice_ids: [32, 31] }] },
  ]) {
    assert.notEqual(checkoutPayloadFingerprint(changed), fingerprint)
  }
})

test('reuses one idempotency key until the fingerprint changes', () => {
  let generated = 0
  const store = createIdempotencyKeyStore(() => `co-key-${String(++generated).padStart(4, '0')}`)

  const first = store.keyFor('fingerprint-a')
  assert.equal(store.keyFor('fingerprint-a'), first)
  assert.equal(generated, 1)

  const second = store.keyFor('fingerprint-b')
  assert.notEqual(second, first)
  assert.equal(generated, 2)

  const third = store.keyFor('fingerprint-b')
  assert.equal(third, second)
  assert.equal(generated, 2)

  store.invalidate()
  assert.notEqual(store.keyFor('fingerprint-b'), third)
  assert.equal(generated, 3)
})

test('new payloads receive new idempotency keys', () => {
  let generated = 0
  const store = createIdempotencyKeyStore(() => `co-key-${String(++generated).padStart(4, '0')}`)
  const first = build().payload
  const second = build({ lines: [line({ quantity: 3 })] , quote: quote({ subtotal_cents: 5490, lines: [{ ...quote().lines[0], quantity: 3, line_total_cents: 5490 }] }) })

  assert.equal(second.ok, true)
  const firstKey = store.keyFor(checkoutPayloadFingerprint(first))
  const retryKey = store.keyFor(checkoutPayloadFingerprint(first))
  const changedKey = store.keyFor(checkoutPayloadFingerprint(second.payload))

  assert.equal(retryKey, firstKey)
  assert.notEqual(changedKey, firstKey)
  assert.equal(store.keyFor(checkoutPayloadFingerprint(second.payload)), changedKey)
})

test('rejects an invalid generated idempotency key', () => {
  const store = createIdempotencyKeyStore(() => 'short')
  assert.throws(() => store.keyFor('fingerprint-a'), /idempotency key is invalid/)
  const punctuation = createIdempotencyKeyStore(() => 'co key with spaces')
  assert.throws(() => punctuation.keyFor('fingerprint-a'), /idempotency key is invalid/)
})

test('maps unknown failures to a safe default', () => {
  assert.deepEqual(toCheckoutFailure(null), { status: 0, code: null, message: 'The order could not be placed.', fields: {} })
  assert.deepEqual(toCheckoutFailure({ status: 502, message: 'Bad gateway' }), { status: 502, code: null, message: 'Bad gateway', fields: {} })
  assert.equal(toCheckoutFailure({ message: '   ' }).message, 'The order could not be placed.')
  assert.deepEqual(toCheckoutFailure({ fields: { line: ['gone'] } }).fields, { line: ['gone'] })
})

test('checkout failures map to user guidance and recovery actions', () => {
  const cases = [
    [{ status: 401, code: null, message: 'Unauthenticated.', fields: {} }, 'sign-in', false],
    [{ status: 409, code: 'price_changed', message: 'x', fields: {} }, 'refresh-quote', true],
    [{ status: 409, code: 'idempotency_conflict', message: 'x', fields: {} }, 'retry', true],
    [{ status: 409, code: 'slot_unavailable', message: 'x', fields: {} }, 'refresh-slots', true],
    [{ status: 409, code: 'slot_full', message: 'x', fields: {} }, 'refresh-slots', true],
    [{ status: 409, code: 'cart_invalid', message: 'x', fields: {} }, 'refresh-quote', true],
    [{ status: 409, code: 'closed', message: 'x', fields: {} }, 'retry', true],
    [{ status: 429, code: null, message: 'x', fields: {} }, 'retry', false],
    [{ status: 0, code: null, message: 'x', fields: {} }, 'retry', false],
  ]

  for (const [failure, recovery, regenerateKey] of cases) {
    const guidance = checkoutErrorGuidance(failure)
    assert.equal(guidance.recovery, recovery)
    assert.equal(guidance.regenerateKey, regenerateKey)
    assert.ok(guidance.message.length > 0)
  }
})

test('server errors get friendly copy and keep the retry behavior', () => {
  for (const status of [500, 502, 503]) {
    const guidance = checkoutErrorGuidance({ status, code: null, message: 'Server Error', fields: {} })
    assert.deepEqual(guidance, {
      message: 'Something went wrong on our side. Your cart is saved, so you can try again in a moment.',
      recovery: 'retry',
      regenerateKey: false,
    })
  }
  // Other statuses still pass the server's message through unchanged.
  assert.equal(checkoutErrorGuidance({ status: 403, code: null, message: 'This branch is not taking orders.', fields: {} }).message, 'This branch is not taking orders.')
})

test('422 failures surface the first field message and keep the key', () => {
  const guidance = checkoutErrorGuidance({
    status: 422,
    code: 'validation',
    message: 'The given data was invalid.',
    fields: { lines: ['One line is no longer available.'], note: ['Keep the note shorter.'] },
  })
  assert.deepEqual(guidance, { message: 'One line is no longer available.', recovery: 'fix-fields', regenerateKey: false })

  const fallback = checkoutErrorGuidance({ status: 422, code: null, message: 'Check the form.', fields: {} })
  assert.deepEqual(fallback, { message: 'Check the form.', recovery: 'fix-fields', regenerateKey: false })
})

test('extra validation messages drop field keys and do not repeat the headline', () => {
  const fields = { 'lines.0.note': ['Too long.'], 'lines.1.note': ['Too long.', 'Not allowed.'], pickup_mode: ['Choose a pickup time.'] }
  assert.deepEqual(extraFieldMessages(fields, 'Too long.'), ['Not allowed.', 'Choose a pickup time.'])
  assert.deepEqual(extraFieldMessages({}, 'Anything'), [])
})
