import type { PickupCode, PickupOrder } from './pickup'

export const PICKUP_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const PICKUP_CODE_LENGTH = 24

/**
 * Mirrors the server's normalization so manual entry tolerates spaces,
 * lowercase letters and the visually ambiguous O/I/L characters. The server
 * remains authoritative and rejects anything that does not normalize to a
 * valid 24-character code.
 */
export function normalizePickupCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .slice(0, PICKUP_CODE_LENGTH)
}

export function isCompletePickupCode(value: string): boolean {
  const normalized = normalizePickupCode(value)
  return normalized.length === PICKUP_CODE_LENGTH
    && [...normalized].every((character) => PICKUP_CODE_ALPHABET.includes(character))
}

/**
 * The pickup code in a scanned QR, or null when the QR holds something else,
 * such as a web address. Stricter than typing: after spaces and dashes are
 * removed, exactly a full code must be left.
 */
export function pickupCodeFromScan(text: string): string | null {
  const compact = text.trim().replace(/[\s-]/g, '')
  if (compact.length !== PICKUP_CODE_LENGTH || !/^[a-z0-9]+$/i.test(compact)) return null
  const normalized = normalizePickupCode(compact)
  return isCompletePickupCode(normalized) ? normalized : null
}

/** Groups the code in fours so it is easier to read aloud and type. */
export function formatPickupCode(value: string): string {
  const normalized = normalizePickupCode(value)
  const groups: string[] = []
  for (let index = 0; index < normalized.length; index += 4) {
    groups.push(normalized.slice(index, index + 4))
  }
  return groups.join(' ')
}

/** A checked code is the confirmation: a ready order is handed over in one tap, paid or not. */
export function canHandOverNow(order: PickupOrder): boolean {
  return order.status === 'ready' && (order.payment?.status === 'paid' || order.payment?.status === 'unpaid')
}

/** "Take €12.50 & hand over", or just "Hand over" once it is paid. */
export function handoverLabel(order: PickupOrder, money: (cents: number) => string): string {
  return order.payment?.status === 'paid' ? 'Hand over order' : `Take ${money(order.payment?.amount_cents ?? order.total_cents)} & hand over`
}

export function pickupCodeMessage(code: PickupCode | null): string {
  if (!code) return 'Loading your pickup code...'
  if (code.available && code.code) return 'Show this code at the pickup point. Staff will scan or type it before handing over your order.'
  if (code.used) return 'This pickup code was used for the completed handover and can no longer be shown.'
  if (code.status === 'completed') return 'This order is complete. The pickup code is no longer active.'
  return code.message ?? 'A pickup code is not active for this order.'
}
