import type { CustomerOrderDetail, CustomerOrderItem, CustomerNotification } from './api'
import { formatWhen, formatWhenInSentence } from './time-format.ts'

/**
 * The one set of status names customers see: tracking, account cards, order
 * activity and the progress steps all read from here.
 */
export const CUSTOMER_STATUS_LABELS: Record<string, string> = {
  pending: 'Placed',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Collected',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

export function customerStatusLabel(status: string): string {
  return CUSTOMER_STATUS_LABELS[status] ?? status
}

/**
 * Heading and place line for an order card: the restaurant leads when the API
 * provides it; otherwise the order number does, as before.
 */
export function orderCardTitle(order: Pick<CustomerOrderDetail, 'id' | 'restaurant' | 'branch'>): { title: string; place: string } {
  const branch = order.branch ? `${order.branch.name}, ${order.branch.city}` : null
  const restaurant = order.restaurant?.name?.trim()
  if (restaurant) return { title: restaurant, place: [branch, `Order #${order.id}`].filter(Boolean).join(' · ') }
  return { title: `Order #${order.id}`, place: branch ?? '' }
}

/** The four steps a customer sees for an order in progress. */
export const ORDER_STEPS = [
  CUSTOMER_STATUS_LABELS.pending,
  CUSTOMER_STATUS_LABELS.accepted,
  CUSTOMER_STATUS_LABELS.preparing,
  CUSTOMER_STATUS_LABELS.ready,
] as const

/** Position of an in-progress order in ORDER_STEPS, or -1 for finished orders. */
export function orderStepIndex(status: string): number {
  return ({ pending: 0, accepted: 1, preparing: 2, ready: 3 } as Record<string, number>)[status] ?? -1
}

/** One line under the account greeting, from the real order statuses only. */
export function accountSummary(orders: Array<Pick<CustomerOrderDetail, 'status'>>): string {
  const ready = orders.filter((order) => order.status === 'ready').length
  const active = orders.filter((order) => isActiveOrder(order.status)).length
  if (ready === 1) return 'Your order is ready for pickup.'
  if (ready > 1) return `${ready} orders are ready for pickup.`
  if (active === 1) return 'You have one order in progress.'
  if (active > 1) return `You have ${active} orders in progress.`
  if (orders.length > 0) return 'Nothing in progress right now.'
  return 'Your orders will appear here.'
}

export function isActiveOrder(status: string): boolean {
  return status === 'pending' || status === 'accepted' || status === 'preparing' || status === 'ready'
}

/** "15:21" today, "Tomorrow 10:30", or "4 Dec, 19:37"; null when the API has no usable value. */
export function formatCustomerDateTime(iso: string | null | undefined, timeZone?: string, now: Date = new Date()): string | null {
  return formatWhen(iso, timeZone, now)
}

/** Same rules as formatCustomerDateTime: the time alone for today, in the branch's timezone. */
export function formatCustomerTimeOrDate(iso: string | null | undefined, timeZone?: string, now: Date = new Date()): string | null {
  return formatWhen(iso, timeZone, now)
}

/**
 * Customer wording for a pickup choice. An ASAP order is never presented as
 * missing data, and a scheduled order falls back to a neutral label rather
 * than a fabricated time.
 */
export function pickupChoiceLabel(
  mode: 'asap' | 'scheduled' | string,
  requestedPickupAtUtc: string | null | undefined,
  timeZone?: string,
): string {
  if (mode === 'asap') return 'As soon as possible'
  const formatted = formatWhenInSentence(requestedPickupAtUtc, timeZone)
  return formatted ? `Scheduled for ${formatted}` : 'Scheduled pickup'
}

/**
 * One payment sentence for both the status banner and the detail row, so a
 * terminal order can never say both "no payment" and "pay at pickup".
 */
export function paymentPresentation(orderStatus: string, paymentStatus?: string | null): string {
  if (paymentStatus === 'paid') {
    if (orderStatus === 'cancelled') return 'Payment was recorded before cancellation. Contact the branch about your payment.'
    if (orderStatus === 'rejected') return 'Payment was recorded before the order was rejected. Contact the branch about your payment.'
    return 'Paid.'
  }
  if (orderStatus === 'rejected' || orderStatus === 'cancelled') return 'No payment was collected.'
  if (paymentStatus === 'unpaid') return 'Pay at pickup.'
  return 'Payment at pickup.'
}

/**
 * The branch's pickup instructions as this order needs them. Branches often
 * write "pay when you collect"; once the order is paid, sentences about
 * paying are left out, and nothing is shown when nothing else is left.
 */
export function pickupInstructionsFor(instructions: string | null | undefined, paymentStatus?: string | null): string | null {
  const text = instructions?.trim() || null
  if (!text || paymentStatus !== 'paid') return text
  const sentences = text.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [text]
  const kept = sentences.map((sentence) => sentence.trim()).filter((sentence) => sentence && !/\bpa(?:y|ys|id|ying|yment|yments)\b/i.test(sentence))
  return kept.join(' ') || null
}

/** Compact line summary for order cards. Item data comes from the order API. */
export function itemsSummary(items: Array<Pick<CustomerOrderItem, 'quantity' | 'product_name_snapshot'>>, maxNames = 2): string | null {
  if (items.length === 0) return null
  const names = items.slice(0, maxNames).map((item) => `${item.quantity}× ${item.product_name_snapshot}`)
  const remaining = items.length - maxNames
  return `${names.join(', ')}${remaining > 0 ? ` + ${remaining} more` : ''}`
}

export function isTerminalOrder(order: Pick<CustomerOrderDetail, 'status'>): boolean {
  return order.status === 'completed' || order.status === 'rejected' || order.status === 'cancelled'
}

/**
 * Where a notification should take the customer. Only same-origin paths are
 * returned; protocol-relative, backslash, control-character and absolute
 * external values all fall back to the order route or the account page.
 */
export function notificationHref(
  item: Pick<CustomerNotification, 'tracking_path' | 'order_id'>,
  origin: string = typeof window !== 'undefined' ? window.location.origin : 'https://sofra.invalid',
): string {
  const fallback = item.order_id && Number.isSafeInteger(item.order_id) && item.order_id > 0 ? `/orders/${item.order_id}` : '/account'
  const raw = item.tracking_path
  if (typeof raw !== 'string') return fallback
  const hasControlCharacter = [...raw].some((character) => {
    const code = character.charCodeAt(0)
    return code < 0x20 || code === 0x7f
  })
  if (hasControlCharacter) return fallback
  const path = raw.trim()
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return fallback
  try {
    const url = new URL(path, origin)
    if (url.origin !== origin) return fallback
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return fallback
  }
}

/** Short, stable notification timestamp: no seconds in the customer view. */
export function formatNotificationTime(iso: string, now: Date = new Date()): string {
  return formatWhen(iso, undefined, now) ?? 'Recently'
}

export function formatAddress(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(', ')
}

export type CustomerOrderGroup = {
  key: 'active' | 'previous'
  label: string
  orders: CustomerOrderDetail[]
}

/**
 * Split order history into in-progress and previous orders, newest first.
 * Grouping is derived only from the real order status and creation time.
 */
export function groupCustomerOrders(orders: CustomerOrderDetail[]): CustomerOrderGroup[] {
  const sorted = [...orders].sort((left, right) => (Date.parse(right.created_at) || 0) - (Date.parse(left.created_at) || 0))
  const active = sorted.filter((order) => isActiveOrder(order.status))
  const previous = sorted.filter((order) => !isActiveOrder(order.status))
  return [
    ...(active.length > 0 ? [{ key: 'active' as const, label: 'In progress', orders: active }] : []),
    ...(previous.length > 0 ? [{ key: 'previous' as const, label: 'Past orders', orders: previous }] : []),
  ]
}

const STAFF_ROLE_LABELS: Record<string, string> = { manager: 'Manager', kitchen: 'Kitchen', pickup: 'Pickup' }

/** A staff role as people read it: "Manager", not "manager". Unknown roles are capitalized as they are. */
export function staffRoleLabel(role: string): string {
  return STAFF_ROLE_LABELS[role] ?? (role.charAt(0).toUpperCase() + role.slice(1))
}
