import type { CartLine } from './cart-domain'

export type PickupMode = 'asap' | 'scheduled'

export type CheckoutLine = {
  product_id: number
  choice_ids: number[]
  quantity: number
  note: string | null
}

export type CheckoutPayload = {
  branch_id: number
  pickup_mode: PickupMode
  scheduled_slot_start?: string
  expected_total_cents: number
  lines: CheckoutLine[]
}

export type CheckoutQuoteLine = {
  id: string
  product_id: number
  quantity: number
  valid: boolean
  reason: string | null
  unit_price_cents: number | null
  line_total_cents: number | null
}

export type CheckoutQuote = {
  valid: boolean
  subtotal_cents: number | null
  lines: CheckoutQuoteLine[]
}

export type CheckoutSlot = {
  starts_at: string
  ends_at: string
  remaining: number
  available: boolean
}

export type CheckoutBlocker =
  | 'empty-cart'
  | 'quote-missing'
  | 'quote-invalid'
  | 'quote-mismatch'
  | 'prices-changed'
  | 'slot-required'
  | 'slot-unavailable'

export type BuildCheckoutResult =
  | { ok: true; payload: CheckoutPayload }
  | { ok: false; reason: CheckoutBlocker }

/**
 * Build the exact `POST /api/orders` payload from the authoritative quote.
 * Local cart snapshots are only used to detect a price that still needs an
 * explicit acknowledgement; they never decide the submitted total.
 */
export function buildCheckoutPayload(input: {
  branchId: number
  lines: CartLine[]
  quote: CheckoutQuote | null
  pickupMode: PickupMode
  scheduledSlotStart?: string | null
  selectedSlot?: CheckoutSlot | null
}): BuildCheckoutResult {
  if (!Number.isSafeInteger(input.branchId) || input.branchId < 1 || input.lines.length === 0) {
    return { ok: false, reason: 'empty-cart' }
  }

  const quote = input.quote
  if (!quote) return { ok: false, reason: 'quote-missing' }
  if (!quote.valid || quote.subtotal_cents === null || quote.subtotal_cents < 0) {
    return { ok: false, reason: 'quote-invalid' }
  }
  if (quote.lines.length !== input.lines.length) return { ok: false, reason: 'quote-mismatch' }

  const quoted = new Map(quote.lines.map((line) => [line.id, line]))
  for (const line of input.lines) {
    const match = quoted.get(line.id)
    if (!match || match.product_id !== line.productId || match.quantity !== line.quantity) {
      return { ok: false, reason: 'quote-mismatch' }
    }
    if (!match.valid || match.unit_price_cents === null) return { ok: false, reason: 'quote-invalid' }
    if (match.unit_price_cents !== line.snapshot.unitCents) return { ok: false, reason: 'prices-changed' }
  }

  const lines: CheckoutLine[] = input.lines.map((line) => ({
    product_id: line.productId,
    choice_ids: [...line.choiceIds],
    quantity: line.quantity,
    note: line.note.trim() === '' ? null : line.note.trim(),
  }))

  if (input.pickupMode === 'scheduled') {
    if (!input.scheduledSlotStart || !input.selectedSlot) return { ok: false, reason: 'slot-required' }
    if (!input.selectedSlot.available || input.selectedSlot.remaining < 1) return { ok: false, reason: 'slot-unavailable' }
    if (input.selectedSlot.starts_at !== input.scheduledSlotStart) return { ok: false, reason: 'slot-required' }
  }

  return {
    ok: true,
    payload: {
      branch_id: input.branchId,
      pickup_mode: input.pickupMode,
      ...(input.pickupMode === 'scheduled' ? { scheduled_slot_start: input.scheduledSlotStart as string } : {}),
      expected_total_cents: quote.subtotal_cents,
      lines,
    },
  }
}

export function checkoutPayloadFingerprint(payload: CheckoutPayload): string {
  return JSON.stringify({
    branch_id: payload.branch_id,
    pickup_mode: payload.pickup_mode,
    scheduled_slot_start: payload.scheduled_slot_start ?? null,
    expected_total_cents: payload.expected_total_cents,
    lines: payload.lines.map((line) => ({
      product_id: line.product_id,
      choice_ids: [...line.choice_ids],
      quantity: line.quantity,
      note: line.note,
    })),
  })
}

type FingerprintKey = { fingerprint: string; key: string }

export type IdempotencyKeyStore = {
  keyFor: (fingerprint: string) => string
  invalidate: () => void
}

/**
 * Reuse one idempotency key while the exact request stays unchanged, so a
 * retry after an uncertain network response cannot create a second order.
 * Any payload change gets a fresh key.
 */
export function createIdempotencyKeyStore(generate: () => string): IdempotencyKeyStore {
  let current: FingerprintKey | null = null
  return {
    keyFor(fingerprint) {
      if (current && current.fingerprint === fingerprint) return current.key
      const key = generate()
      if (!/^[A-Za-z0-9._-]{8,128}$/.test(key)) throw new Error('The generated idempotency key is invalid.')
      current = { fingerprint, key }
      return key
    },
    invalidate() {
      current = null
    },
  }
}

export function createCheckoutKey(): string {
  const source = globalThis.crypto
  if (source && typeof source.randomUUID === 'function') return `co-${source.randomUUID()}`
  const bytes = new Uint8Array(16)
  if (source && typeof source.getRandomValues === 'function') source.getRandomValues(bytes)
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256)
  return `co-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

export type CheckoutFailure = {
  status: number
  code: string | null
  message: string
  fields: Record<string, string[]>
}

export type CheckoutRecovery = 'sign-in' | 'refresh-quote' | 'refresh-slots' | 'retry' | 'fix-fields' | 'none'

export type CheckoutErrorGuidance = {
  message: string
  recovery: CheckoutRecovery
  regenerateKey: boolean
}

export function toCheckoutFailure(cause: unknown): CheckoutFailure {
  if (cause !== null && typeof cause === 'object') {
    const value = cause as { status?: unknown; code?: unknown; message?: unknown; fields?: unknown }
    return {
      status: typeof value.status === 'number' ? value.status : 0,
      code: typeof value.code === 'string' ? value.code : null,
      message: typeof value.message === 'string' && value.message.trim() !== '' ? value.message : 'The order could not be placed.',
      fields: value.fields !== null && typeof value.fields === 'object' ? value.fields as Record<string, string[]> : {},
    }
  }
  return { status: 0, code: null, message: 'The order could not be placed.', fields: {} }
}

export function checkoutErrorGuidance(failure: CheckoutFailure): CheckoutErrorGuidance {
  const firstField = Object.values(failure.fields).flat()[0]

  if (failure.status === 401) {
    return { message: 'Your session expired. Sign in again to place this order. Your cart is saved.', recovery: 'sign-in', regenerateKey: false }
  }

  if (failure.status === 409) {
    switch (failure.code) {
      case 'price_changed':
        return { message: 'Menu prices changed while you were checking out. Review the updated total and acknowledge it before submitting again.', recovery: 'refresh-quote', regenerateKey: true }
      case 'idempotency_conflict':
        return { message: 'This checkout attempt no longer matches the order. Review the cart and submit again.', recovery: 'retry', regenerateKey: true }
      case 'slot_unavailable':
      case 'slot_full':
        return { message: 'That pickup time is no longer available. Choose another time.', recovery: 'refresh-slots', regenerateKey: true }
      case 'cart_invalid':
        return { message: 'One or more items are no longer available. Review the cart before submitting again.', recovery: 'refresh-quote', regenerateKey: true }
      case 'closed':
        return { message: 'This branch is not accepting ASAP orders right now. Choose a scheduled pickup time or try again later.', recovery: 'retry', regenerateKey: true }
      default:
        return { message: failure.message, recovery: 'retry', regenerateKey: true }
    }
  }

  if (failure.status === 422) {
    return { message: firstField || failure.message, recovery: 'fix-fields', regenerateKey: false }
  }

  if (failure.status === 429) {
    return { message: 'Too many order attempts. Wait a moment and try again. Your cart is saved.', recovery: 'retry', regenerateKey: false }
  }

  return {
    message: failure.status === 0
      ? 'The server could not be reached. Your cart is saved; retry when the connection returns.'
      : failure.status >= 500
        // Server errors carry framework text such as "Server Error"; never show that to customers.
        ? 'Something went wrong on our side. Your cart is saved, so you can try again in a moment.'
        : failure.message,
    recovery: 'retry',
    regenerateKey: false,
  }
}

/** Calendar date (YYYY-MM-DD) in the branch's timezone. */
export function dateInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** Short "HH:mm–HH:mm" label for a slot, rendered in the branch's timezone. */
export function formatPickupSlot(startsAt: string, endsAt: string, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return ''
  return `${formatter.format(start)}–${formatter.format(end)}`
}

export type PartOfDay = 'morning' | 'afternoon' | 'evening'

export const partOfDayLabels: Record<PartOfDay, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' }

/** Before 12:00 is morning, before 17:00 afternoon, the rest evening, by the branch's own clock. */
export function partOfDay(startsAt: string, timeZone: string): PartOfDay {
  const start = new Date(startsAt)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(start))
  if (hour < 12) return 'morning'
  return hour < 17 ? 'afternoon' : 'evening'
}

/** Slots split by part of day, in order; parts with no slots are left out. */
export function groupSlotsByPartOfDay(slots: CheckoutSlot[], timeZone: string): Array<{ part: PartOfDay; slots: CheckoutSlot[]; available: number }> {
  const parts: PartOfDay[] = ['morning', 'afternoon', 'evening']
  return parts
    .map((part) => {
      const inPart = slots.filter((slot) => partOfDay(slot.starts_at, timeZone) === part)
      return { part, slots: inPart, available: inPart.filter((slot) => slot.available).length }
    })
    .filter((group) => group.slots.length > 0)
}

/**
 * Whether a pickup day can be booked: from today up to `advanceDays` ahead, the
 * same window the slots endpoint uses. Unknown `advanceDays` sets no upper limit.
 */
export function bookingDayProblem(date: string, today: string, lastDay: string | null): 'past' | 'too-far' | null {
  if (!date || !today) return null
  if (date < today) return 'past'
  if (lastDay && date > lastDay) return 'too-far'
  return null
}

/** "You can book up to 7 days ahead." */
export function bookingWindowMessage(advanceDays: number): string {
  if (advanceDays <= 0) return 'You can only book a pickup time for today.'
  return `You can book up to ${advanceDays} ${advanceDays === 1 ? 'day' : 'days'} ahead.`
}

/**
 * Extra validation messages to show under the headline, without the API's
 * field keys ("lines.0.note") and without repeating the headline itself.
 */
export function extraFieldMessages(fields: Record<string, string[]>, headline: string): string[] {
  const seen = new Set([headline])
  const messages: string[] = []
  for (const list of Object.values(fields)) {
    for (const message of list) {
      if (seen.has(message)) continue
      seen.add(message)
      messages.push(message)
    }
  }
  return messages
}
