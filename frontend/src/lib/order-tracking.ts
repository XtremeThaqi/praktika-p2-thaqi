import type { CustomerOrderBranch, CustomerOrderDetail } from './api'
import { customerStatusLabel, formatCustomerTimeOrDate, paymentPresentation, pickupChoiceLabel } from './customer-display.ts'
import { euro } from './money.ts'
import type { ConnectionState } from './realtime-state'

type TrackedOrder = Pick<CustomerOrderDetail,
  'status' | 'restaurant' | 'branch' | 'pickup_mode' | 'requested_pickup_at_utc' | 'estimated_ready_at_utc' | 'total_cents' | 'payment' | 'status_history'>

export type TrackingTone = 'progress' | 'ready' | 'done' | 'stopped'

export type TrackingSummary = {
  tone: TrackingTone
  /** The shared status name, as on the account cards and in order activity. */
  status: string
  /** What is happening now. */
  lead: string
  /** What the customer should do next, if anything. */
  next: string | null
  /** The restaurant's reason for stopping the order, when it gave one. */
  reason: string | null
}

function minutesUntil(iso: string | null | undefined, nowMs: number): number | null {
  if (!iso) return null
  const target = Date.parse(iso)
  if (Number.isNaN(target)) return null
  return Math.ceil((target - nowMs) / 60_000)
}

function lastEntryFor(order: Pick<CustomerOrderDetail, 'status_history'>, status: string) {
  return [...(order.status_history ?? [])].reverse().find((entry) => entry.to_status === status) ?? null
}

/** "In 25 min", "In 1 h 5 min"; null once the time has passed. */
export function timeUntilLabel(minutes: number | null): string | null {
  if (minutes === null || minutes <= 0) return null
  if (minutes < 60) return `In ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `In ${hours} h ${rest} min` : `In ${hours} h`
}

/**
 * The status card: what is happening and what to do next, from the saved
 * order only. A ready time is never invented, and an estimate that has passed
 * is said plainly instead of pretending the order is ready.
 */
export function trackingSummary(order: TrackedOrder, nowMs: number, now: Date = new Date(nowMs)): TrackingSummary {
  const status = customerStatusLabel(order.status)
  const zone = order.branch?.timezone
  const readyAt = formatCustomerTimeOrDate(order.estimated_ready_at_utc, zone, now)
  const minutes = minutesUntil(order.estimated_ready_at_utc, nowMs)
  const late = minutes !== null && minutes <= 0

  switch (order.status) {
    case 'pending':
      return {
        tone: 'progress', status, reason: null,
        lead: 'Waiting for the restaurant to accept your order.',
        next: 'You’ll see a ready time here as soon as they do.',
      }
    case 'accepted':
    case 'preparing': {
      const lead = order.status === 'accepted' ? 'The restaurant accepted your order.' : 'The kitchen is making your order.'
      let next = 'The restaurant will confirm a ready time shortly.'
      if (readyAt && late) next = `It was due around ${readyAt}. This page updates as soon as it’s ready or the time changes.`
      else if (readyAt) next = `Plan to arrive around ${readyAt}.`
      return { tone: 'progress', status, reason: null, lead, next }
    }
    case 'ready': {
      const paid = order.payment?.status === 'paid'
      return {
        tone: 'ready', status, reason: null,
        lead: 'Your order is waiting at the counter.',
        next: paid ? 'Show this code at the counter.' : `Show this code and pay ${euro(order.total_cents)} at the counter.`,
      }
    }
    case 'completed': {
      const collected = formatCustomerTimeOrDate(lastEntryFor(order, 'completed')?.changed_at_utc, zone, now)
      return { tone: 'done', status, reason: null, lead: collected ? `Collected at ${collected}. Enjoy your meal.` : 'Collected. Enjoy your meal.', next: null }
    }
    case 'rejected':
    case 'cancelled': {
      const reason = lastEntryFor(order, order.status)?.reason?.trim() || null
      const lead = order.status === 'rejected'
        ? 'The restaurant couldn’t take this order.'
        : 'This order was cancelled.'
      return { tone: 'stopped', status, reason, lead, next: paymentPresentation(order.status, order.payment?.status) }
    }
    default:
      return { tone: 'progress', status, reason: null, lead: 'We’re checking on your order.', next: null }
  }
}

export type PickupTimeCard = {
  label: string
  value: string
  detail: string | null
  late: boolean
}

/**
 * One pickup-time card that changes with the status: the time the customer
 * asked for until the restaurant accepts, then the confirmed ready time.
 * Ready, collected and stopped orders have no card; the status card says it.
 */
export function pickupTimeCard(order: TrackedOrder, nowMs: number, now: Date = new Date(nowMs)): PickupTimeCard | null {
  const zone = order.branch?.timezone
  const requested = pickupChoiceLabel(order.pickup_mode, order.requested_pickup_at_utc, zone)

  if (order.status === 'pending') {
    return {
      label: 'You asked for',
      value: requested,
      detail: order.pickup_mode === 'asap'
        ? 'The restaurant sets a ready time when it accepts.'
        : 'The restaurant confirms the time when it accepts.',
      late: false,
    }
  }

  if (order.status !== 'accepted' && order.status !== 'preparing') return null

  const readyAt = formatCustomerTimeOrDate(order.estimated_ready_at_utc, zone, now)
  if (!readyAt) return { label: 'Ready time', value: 'Not set yet', detail: `You asked for: ${requested}`, late: false }

  const minutes = minutesUntil(order.estimated_ready_at_utc, nowMs)
  const late = minutes !== null && minutes <= 0
  const asked = order.pickup_mode === 'scheduled' ? `You asked for ${requested.replace(/^Scheduled for /, '')}` : null
  const until = late ? 'Running a little late' : timeUntilLabel(minutes)
  return { label: 'Ready around', value: readyAt, detail: [until, asked].filter(Boolean).join(' · ') || null, late }
}

export type LiveIndicator = 'live' | 'connecting' | 'reconnecting' | 'failed' | 'unavailable'

/** Quiet period before a dropped connection is mentioned at all. */
export const RECONNECT_NOTICE_AFTER_MS = 10_000
/** After this long without a connection, offer a manual refresh. */
export const RECONNECT_GIVE_UP_AFTER_MS = 60_000

/**
 * What the live indicator shows. Short drops (and the first connection) stay
 * silent; a longer one says it is reconnecting; only a long one asks the
 * customer to refresh.
 */
export function liveIndicator(state: ConnectionState, downSinceMs: number | null, nowMs: number): LiveIndicator {
  if (state === 'unconfigured') return 'unavailable'
  if (state === 'connected') return 'live'
  const downFor = downSinceMs === null ? 0 : nowMs - downSinceMs
  if (downFor >= RECONNECT_GIVE_UP_AFTER_MS) return 'failed'
  if (downFor >= RECONNECT_NOTICE_AFTER_MS) return 'reconnecting'
  return 'connecting'
}

/** A map search for the branch's saved address; null without a street address. */
export function directionsHref(branch: Pick<CustomerOrderBranch, 'address_line_1' | 'postal_code' | 'city'> | null | undefined): string | null {
  const street = branch?.address_line_1?.trim()
  if (!street) return null
  const place = [branch?.postal_code?.trim(), branch?.city?.trim()].filter(Boolean).join(' ')
  const query = [street, place].filter(Boolean).join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/** Status changes for "Order activity", oldest first, in the shared names. */
export function orderActivity(order: Pick<CustomerOrderDetail, 'status_history' | 'ready_time_history' | 'branch'>, now: Date = new Date()) {
  const zone = order.branch?.timezone
  const statuses = (order.status_history ?? []).map((entry) => ({
    key: `status-${entry.version}`,
    at: entry.changed_at_utc,
    title: customerStatusLabel(entry.to_status),
    detail: entry.reason?.trim() || null,
  }))
  const times = (order.ready_time_history ?? []).map((entry, index) => {
    const to = formatCustomerTimeOrDate(entry.new_ready_at_utc, zone, now)
    return {
      key: `time-${index}`,
      at: entry.changed_at_utc,
      title: to ? `Ready time changed to ${to}` : 'Ready time changed',
      detail: entry.reason?.trim() || null,
    }
  })
  return [...statuses, ...times]
    .sort((left, right) => (Date.parse(left.at) || 0) - (Date.parse(right.at) || 0))
    .map((entry) => ({ ...entry, when: formatCustomerTimeOrDate(entry.at, zone, now) }))
}

/**
 * Whether to offer the cancel button. The backend decides (can_cancel uses
 * the same rule as the cancel route); without that field, no button.
 */
export function canCustomerCancel(order: Pick<CustomerOrderDetail, 'can_cancel'>): boolean {
  return order.can_cancel === true
}

/** Why a cancel was refused, from the order's status after re-reading it. */
export function cancelRefusedMessage(status: string, hasPhone: boolean): string {
  const call = hasPhone ? ' If you need to change it, call the restaurant.' : ''
  if (status === 'rejected' || status === 'cancelled' || status === 'completed') {
    return `This order was already ${customerStatusLabel(status).toLowerCase()}, so there was nothing to cancel.`
  }
  return `The restaurant accepted your order just before you cancelled, so it can no longer be cancelled here.${call}`
}

type SignedInAccount = { name: string; is_platform_admin: boolean; memberships: unknown[] } | null | undefined

export type OrderNotFoundCopy = {
  title: string
  body: string
  /** Set when a staff account is signed in: the page offers to sign out and sign in as the customer. */
  staffName: string | null
}

/**
 * What the order page says when the order can't be opened. Orders open only
 * for the customer who placed them, and a browser keeps one sign-in for every
 * tab: signing in as staff in another tab replaces the customer's session. So
 * a staff account gets a clear way back instead of "this order doesn't exist".
 */
export function orderNotFoundCopy(account: SignedInAccount): OrderNotFoundCopy {
  const staff = Boolean(account && (account.is_platform_admin || account.memberships.length > 0))
  if (account && staff) {
    return {
      title: 'This order is on another account',
      body: `You’re signed in as ${account.name}, a staff account. Orders open only for the customer who placed them. If you signed in as staff in another tab, this tab was signed in as staff too. Sign in as the customer to see this order.`,
      staffName: account.name,
    }
  }
  return {
    title: 'We couldn’t find this order',
    body: 'It isn’t on this account, or the link is wrong. Every order you placed is listed in your account.',
    staffName: null,
  }
}
