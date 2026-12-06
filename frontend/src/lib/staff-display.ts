// Wording and ordering for the staff workspaces (kitchen, pickup, manager).
// Presentation only: every action keeps the API's own rules. Only pure
// imports, so unit tests can load it.
import { formatWhenInSentence } from './time-format.ts'

export type DeadlineTimer = { label: string; late: boolean; soon: boolean }

/** "12 min left", "Due now" or "Late by 8 min", shown once per card. */
export function deadlineTimer(estimatedReadyAtUtc: string | null | undefined, nowMs: number): DeadlineTimer {
  const target = estimatedReadyAtUtc ? Date.parse(estimatedReadyAtUtc) : Number.NaN
  if (!Number.isFinite(target)) return { label: 'No ready time yet', late: false, soon: false }
  const diff = target - nowMs
  if (diff > 0) {
    const minutes = Math.ceil(diff / 60_000)
    return { label: `${minutes} min left`, late: false, soon: minutes <= 5 }
  }
  const late = Math.floor(-diff / 60_000)
  if (late < 1) return { label: 'Due now', late: false, soon: true }
  return { label: `Late by ${late} min`, late: true, soon: false }
}

/** "As soon as possible", "Pickup at 19:00", "Pickup tomorrow 10:30"; never "Not set" for ASAP. */
export function pickupLine(pickupMode: string, requestedPickupAtUtc: string | null | undefined, timeZone?: string | null, now: Date | number = new Date()): string {
  if (pickupMode === 'asap') return 'As soon as possible'
  const when = formatWhenInSentence(requestedPickupAtUtc, timeZone, now)
  if (!when) return 'Scheduled pickup'
  return /^\d/.test(when) && !when.includes(',') ? `Pickup at ${when}` : `Pickup ${when}`
}

type KitchenOrderLike = {
  status: string
  preparation: { items_total: number; all_items_completed: boolean; packaging_confirmed: boolean }
}

export type KitchenStep = 'start' | 'items' | 'packaging' | 'ready' | 'done' | null

/**
 * The one next step for a kitchen card, using the same conditions as the API
 * and the buttons it replaces: start an accepted order; while preparing,
 * finish every item, then confirm packaging, then mark ready.
 */
export function kitchenStep(order: KitchenOrderLike): KitchenStep {
  if (order.status === 'accepted') return 'start'
  if (order.status === 'ready') return 'done'
  if (order.status !== 'preparing') return null
  if (!order.preparation.all_items_completed) return 'items'
  if (!order.preparation.packaging_confirmed) return 'packaging'
  return order.preparation.items_total > 0 ? 'ready' : 'items'
}

type Deadlined = { id: number; estimated_ready_at_utc: string | null; requested_pickup_at_utc?: string | null }

/** Earliest deadline first; orders without one go last, then by requested pickup and number. */
export function byDeadline<T extends Deadlined>(orders: T[]): T[] {
  const key = (value: string | null | undefined) => {
    const ms = value ? Date.parse(value) : Number.NaN
    return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY
  }
  return [...orders].sort((a, b) =>
    key(a.estimated_ready_at_utc) - key(b.estimated_ready_at_utc)
    || key(a.requested_pickup_at_utc) - key(b.requested_pickup_at_utc)
    || a.id - b.id)
}
