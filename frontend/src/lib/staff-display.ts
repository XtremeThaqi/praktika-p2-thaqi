// Wording and ordering for the staff workspaces (kitchen, pickup, manager).
// Presentation only: every action keeps the API's own rules. Only pure
// imports, so unit tests can load it.
import { formatWhenInSentence } from './time-format.ts'

export type DeadlineTimer = { label: string; late: boolean; soon: boolean }

/** "8 min", "2 h 15 min", "3 h" or "11 days" for a whole number of minutes. */
export function formatDuration(totalMinutes: number): string {
  const minutes = Math.max(0, Math.floor(totalMinutes))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest ? `${hours} h ${rest} min` : `${hours} h`
  }
  const days = Math.floor(minutes / (24 * 60))
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

/** "12 min left", "Due now" or "Late by 2 h 15 min", shown once per card. */
export function deadlineTimer(estimatedReadyAtUtc: string | null | undefined, nowMs: number): DeadlineTimer {
  const target = estimatedReadyAtUtc ? Date.parse(estimatedReadyAtUtc) : Number.NaN
  if (!Number.isFinite(target)) return { label: 'No ready time yet', late: false, soon: false }
  const diff = target - nowMs
  if (diff > 0) {
    const minutes = Math.ceil(diff / 60_000)
    return { label: `${formatDuration(minutes)} left`, late: false, soon: minutes <= 5 }
  }
  const late = Math.floor(-diff / 60_000)
  if (late < 1) return { label: 'Due now', late: false, soon: true }
  return { label: `Late by ${formatDuration(late)}`, late: true, soon: false }
}

/** Rejected and cancelled orders were closed without a pickup. */
export function closedWithoutPickup(status: string): boolean {
  return status === 'rejected' || status === 'cancelled'
}

/** Payment line for a manager card: a closed order took no payment, whatever its record says. */
export function managerPaymentLabel(orderStatus: string, payment: { status: string } | null | undefined): string {
  if (payment?.status === 'paid') return 'Paid'
  if (closedWithoutPickup(orderStatus)) return 'No payment taken'
  return payment ? 'Pay at pickup' : 'No payment record'
}

/** Item line for a manager card: nothing in a closed order is still "Pending". */
export function itemPreparationLabel(orderStatus: string, itemStatus: string): string {
  if (itemStatus === 'completed') return 'Completed'
  if (closedWithoutPickup(orderStatus)) return 'Not prepared'
  return itemStatus === 'in_progress' ? 'In progress' : 'Pending'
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
