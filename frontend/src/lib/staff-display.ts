// Wording and ordering for the staff workspaces (kitchen, pickup, manager).
// Presentation only: every action keeps the API's own rules. Only pure
// imports, so unit tests can load it.
import { formatWhenInSentence } from './time-format.ts'

export type DeadlineTimer = { label: string; late: boolean; soon: boolean }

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

/** Items by quantity, as the customer ordered them: 2 × Pepperoni is 2 items on every screen. */
export function itemCount(items: ReadonlyArray<{ quantity: number }>): number {
  return items.reduce((sum, item) => sum + item.quantity, 0)
}

export function closedWithoutPickup(status: string): boolean {
  return status === 'rejected' || status === 'cancelled'
}

// A closed order took no payment, whatever its record says.
export function managerPaymentLabel(orderStatus: string, payment: { status: string } | null | undefined): string {
  if (payment?.status === 'paid') return 'Paid'
  if (closedWithoutPickup(orderStatus)) return 'No payment taken'
  return payment ? 'Pay at pickup' : 'No payment record'
}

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
