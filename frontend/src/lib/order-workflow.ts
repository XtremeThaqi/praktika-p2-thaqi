export const ORDER_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]
export type PreparationStatus = 'pending' | 'in_progress' | 'completed'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready for pickup',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

export const KITCHEN_STATUSES: OrderStatus[] = ['accepted', 'preparing', 'ready']
export const OVERDUE_READY_LABEL = 'Estimated time has passed; waiting for an update.'

export type PreparationSummary = {
  items_total: number
  items_completed: number
  all_items_completed: boolean
  packaging_confirmed: boolean
}

export function statusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status as OrderStatus] ?? status
}

export function preparationLabel(status: PreparationStatus): string {
  if (status === 'in_progress') return 'In progress'
  if (status === 'completed') return 'Completed'
  return 'Pending'
}

export function formatInZone(iso: string | null, timeZone?: string): string {
  if (!iso) return 'Not set'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Not set'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(date)
}

export function readyCountdown(iso: string | null, nowMs: number): { minutes: number; overdue: boolean; label: string } {
  if (!iso) return { minutes: 0, overdue: false, label: 'Waiting for the restaurant to set a time.' }
  const target = Date.parse(iso)
  if (Number.isNaN(target)) return { minutes: 0, overdue: false, label: 'Waiting for the restaurant to set a time.' }
  const minutes = Math.max(0, Math.ceil((target - nowMs) / 60_000))
  if (minutes <= 0) return { minutes: 0, overdue: true, label: OVERDUE_READY_LABEL }
  return { minutes, overdue: false, label: `${minutes} min remaining` }
}

export function serverClockOffset(serverTimeUtc: string | null | undefined, clientNowMs: number): number {
  const server = serverTimeUtc ? Date.parse(serverTimeUtc) : Number.NaN
  return Number.isFinite(server) ? server - clientNowMs : 0
}

export function canMarkReady(summary: PreparationSummary): boolean {
  return summary.items_total > 0 && summary.all_items_completed && summary.packaging_confirmed
}

export function nextPreparationAction(status: PreparationStatus): 'in_progress' | 'completed' | null {
  if (status === 'pending') return 'in_progress'
  if (status === 'in_progress') return 'completed'
  return null
}

function localDateTimeValue(ms: number): string {
  const date = new Date(ms)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function suggestedEstimatedReadyLocal(requestedPickupAtUtc: string | null, prepMinutes: number, nowMs: number): string {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now()
  const requested = requestedPickupAtUtc ? Date.parse(requestedPickupAtUtc) : Number.NaN
  const base = Number.isFinite(requested) && requested > now + 60_000
    ? requested
    : now + Math.max(1, prepMinutes) * 60_000
  return localDateTimeValue(base)
}

export function localInputToUtc(value: string): string | null {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}
