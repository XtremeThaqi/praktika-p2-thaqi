// How the manager and kitchen screens group, order and colour their orders.
// Only pure imports, so unit tests can load it.
import { byDeadline } from './staff-display.ts'

/** A new order waiting longer than this turns orange and chimes once more. */
export const NEW_ORDER_WAIT_LIMIT_MS = 3 * 60_000
/** The kitchen timer turns orange this close to the deadline. */
export const DEADLINE_SOON_MS = 5 * 60_000

export type ManagerSection = 'new' | 'progress' | 'ready' | 'finished'
export const MANAGER_SECTIONS: Array<{ id: ManagerSection; title: string }> = [
  { id: 'new', title: 'New' },
  { id: 'progress', title: 'In progress' },
  { id: 'ready', title: 'Ready' },
  { id: 'finished', title: 'Finished today' },
]

export function managerSection(status: string): ManagerSection {
  if (status === 'pending') return 'new'
  if (status === 'accepted' || status === 'preparing') return 'progress'
  if (status === 'ready') return 'ready'
  return 'finished'
}

type ManagerOrderLike = {
  id: number
  status: string
  created_at: string
  estimated_ready_at_utc: string | null
  requested_pickup_at_utc?: string | null
  status_history?: Array<{ changed_at_utc: string }>
}

const time = (iso: string | null | undefined) => {
  const ms = iso ? Date.parse(iso) : Number.NaN
  return Number.isFinite(ms) ? ms : 0
}

/** When an order last changed status: what "newest first" means for finished orders. */
function closedAt(order: ManagerOrderLike): number {
  return Math.max(time(order.created_at), ...(order.status_history ?? []).map((entry) => time(entry.changed_at_utc)))
}

/**
 * New orders newest first; in progress and ready by their ready time, the
 * earliest first; finished ones by when they closed, the latest first.
 */
export function groupManagerOrders<T extends ManagerOrderLike>(orders: T[]): Record<ManagerSection, T[]> {
  const groups: Record<ManagerSection, T[]> = { new: [], progress: [], ready: [], finished: [] }
  const seen = new Set<number>()
  for (const order of orders) {
    if (seen.has(order.id)) continue
    seen.add(order.id)
    groups[managerSection(order.status)].push(order)
  }
  groups.new.sort((a, b) => time(b.created_at) - time(a.created_at) || b.id - a.id)
  groups.progress = byDeadline(groups.progress)
  groups.ready = byDeadline(groups.ready)
  groups.finished.sort((a, b) => closedAt(b) - closedAt(a) || b.id - a.id)
  return groups
}

/** A pending order that has waited longer than the limit for a decision. */
export function waitingTooLong(order: { status: string; created_at: string }, nowMs: number, limitMs = NEW_ORDER_WAIT_LIMIT_MS): boolean {
  return order.status === 'pending' && time(order.created_at) > 0 && nowMs - time(order.created_at) > limitMs
}

/** "just now", "2 min", "1 h 5 min" since the order was placed. */
export function waitingLabel(createdAt: string, nowMs: number): string {
  const minutes = Math.floor(Math.max(0, nowMs - time(createdAt)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`
}

/**
 * Pending order ids that were not there before. The first load announces
 * nothing (previous is null), so opening the screen never rings.
 */
export function newArrivals(previous: ReadonlySet<number> | null, orders: Array<{ id: number; status: string }>): number[] {
  if (previous === null) return []
  return orders.filter((order) => order.status === 'pending' && !previous.has(order.id)).map((order) => order.id)
}

/** The first word of a name, for compact cards. */
export function firstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0]
  return first || 'Customer'
}

export type TimerTone = 'calm' | 'soon' | 'late' | 'none'

/** Grey while there is time, orange from five minutes before, red once late. */
export function timerTone(estimatedReadyAtUtc: string | null | undefined, nowMs: number): TimerTone {
  const target = estimatedReadyAtUtc ? Date.parse(estimatedReadyAtUtc) : Number.NaN
  if (!Number.isFinite(target)) return 'none'
  const left = target - nowMs
  if (left < -60_000) return 'late'
  if (left <= DEADLINE_SOON_MS) return 'soon'
  return 'calm'
}

export type KitchenStage = 'start' | 'cooking' | 'pack'
export const KITCHEN_STAGES: Array<{ id: KitchenStage; title: string; empty: string }> = [
  { id: 'start', title: 'To start', empty: 'Nothing waiting to start.' },
  { id: 'cooking', title: 'Cooking', empty: 'Nothing on the stove.' },
  { id: 'pack', title: 'Ready to pack', empty: 'Nothing to pack yet.' },
]

type KitchenOrderLike = {
  id: number
  status: string
  estimated_ready_at_utc: string | null
  requested_pickup_at_utc?: string | null
  preparation: { items_total: number; all_items_completed: boolean }
}

/** Which column a ticket sits in; ready (and closed) orders have left the kitchen. */
export function kitchenStage(order: KitchenOrderLike): KitchenStage | null {
  if (order.status === 'accepted') return 'start'
  if (order.status !== 'preparing') return null
  return order.preparation.items_total > 0 && order.preparation.all_items_completed ? 'pack' : 'cooking'
}

export function groupKitchenOrders<T extends KitchenOrderLike>(orders: T[]): Record<KitchenStage, T[]> {
  const groups: Record<KitchenStage, T[]> = { start: [], cooking: [], pack: [] }
  for (const order of byDeadline(orders)) {
    const stage = kitchenStage(order)
    if (stage) groups[stage].push(order)
  }
  return groups
}

type PreparedItem = { id: number; preparation_status: string }
type PreparedOrder<I extends PreparedItem> = {
  status: string
  items: I[]
  preparation: { items_total: number; items_completed: number; all_items_completed: boolean; packaging_confirmed: boolean }
}

/** The order as it will be once this item is finished: used while the step waits to be sent. */
export function withItemCompleted<I extends PreparedItem, T extends PreparedOrder<I>>(order: T, itemId: number): T {
  const item = order.items.find((entry) => entry.id === itemId)
  if (!item || item.preparation_status === 'completed') return order
  const completed = Math.min(order.preparation.items_total, order.preparation.items_completed + 1)
  return {
    ...order,
    items: order.items.map((entry) => entry.id === itemId ? { ...entry, preparation_status: 'completed' } : entry),
    preparation: { ...order.preparation, items_completed: completed, all_items_completed: order.preparation.items_total > 0 && completed >= order.preparation.items_total },
  }
}
