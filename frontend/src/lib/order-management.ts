import { request } from './api.ts'
import type { OrderStatus, PreparationStatus } from './order-workflow'

export type OrderUser = { id: number; name: string }
export type OrderItemOption = {
  group_name_snapshot: string
  choice_name_snapshot: string
  price_delta_cents_snapshot: number
}
export type PreparationEvent = {
  from_status: PreparationStatus | null
  to_status: PreparationStatus
  station_id: number | null
  changed_by: OrderUser | null
  changed_at_utc: string
}
export type ManagedOrderItem = {
  id: number
  product_id: number
  product_name_snapshot: string
  quantity: number
  unit_price_cents: number
  line_total_cents: number
  note: string | null
  station_id: number | null
  station_name_snapshot: string | null
  preparation_status: PreparationStatus
  preparation_started_at_utc: string | null
  preparation_completed_at_utc: string | null
  completed_by: OrderUser | null
  options: OrderItemOption[]
  preparation_events: PreparationEvent[]
}
export type StatusHistoryEntry = {
  version: number
  from_status: OrderStatus | null
  to_status: OrderStatus
  reason: string | null
  changed_by: OrderUser | null
  changed_at_utc: string
}
export type ReadyTimeHistoryEntry = {
  previous_ready_at_utc: string | null
  new_ready_at_utc: string
  reason: string
  changed_by: OrderUser | null
  changed_at_utc: string
}
export type ManagedOrder = {
  id: number
  branch_id: number
  pickup_slot_id: number | null
  pickup_mode: 'asap' | 'scheduled'
  requested_pickup_at_utc: string | null
  estimated_ready_at_utc: string | null
  preparation_started_at_utc: string | null
  packaging_confirmed_at_utc: string | null
  capacity_released_at_utc: string | null
  status: OrderStatus
  status_version: number
  total_cents: number
  /** Minutes to suggest for a ready time: the order's longest dish, or the branch default. Sent since the kitchen ready-time change. */
  suggested_prep_minutes?: number
  server_time_utc: string
  created_at: string
  customer: OrderUser | null
  packaging_confirmed_by: OrderUser | null
  items: ManagedOrderItem[]
  payment: { status: string; amount_cents: number } | null
  status_history: StatusHistoryEntry[]
  ready_time_history: ReadyTimeHistoryEntry[]
  preparation: {
    items_total: number
    items_completed: number
    all_items_completed: boolean
    packaging_confirmed: boolean
    viewer_station_id: number | null
  }
}
export type OrderPage = {
  data: ManagedOrder[]
  meta: {
    current_page: number
    last_page: number
    total: number
    counts: Record<string, number>
    viewer_station_id?: number | null
    server_time_utc?: string
  }
}

const data = async <T>(url: string, options: RequestInit = {}): Promise<T> => (await request<{ data: T }>(url, options)).data
const query = (statuses?: string[], page = 1, extra: Record<string, string> = {}) => {
  const params = new URLSearchParams({ page: String(page), ...extra })
  if (statuses?.length) params.set('status', statuses.join(','))
  return `?${params.toString()}`
}
const managerPath = (branch: number, suffix = '') => `/api/manage/branches/${branch}/orders${suffix}`
const kitchenPath = (branch: number, suffix = '') => `/api/kitchen/branches/${branch}/orders${suffix}`
/** keepalive lets a step that waited for its undo window finish while the page closes. */
type Send = { keepalive?: boolean }
const post = (body: unknown, send: Send = {}): RequestInit => ({ method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), keepalive: send.keepalive })

export const ACTIVE_MANAGER_STATUSES = ['pending', 'accepted', 'preparing', 'ready']
/** Enough for a busy evening on one screen; the API allows up to 100. */
export const STAFF_PAGE_SIZE = 100

export const orderManagement = {
  managerOrders: (branch: number, statuses?: string[], page = 1) => request<OrderPage>(managerPath(branch, query(statuses, page))),
  /** Everything still open, on one page. */
  managerActiveOrders: (branch: number) => request<OrderPage>(managerPath(branch, query(ACTIVE_MANAGER_STATUSES, 1, { per_page: String(STAFF_PAGE_SIZE) }))),
  /** Completed, rejected and cancelled since midnight in the branch's time zone. */
  managerFinishedToday: (branch: number) => request<OrderPage>(managerPath(branch, query(undefined, 1, { finished: 'today', per_page: String(STAFF_PAGE_SIZE) }))),
  managerOrder: (branch: number, order: number) => data<ManagedOrder>(managerPath(branch, `/${order}`)),
  accept: (branch: number, order: number, estimatedReadyAt: string, send?: Send) => data<ManagedOrder>(managerPath(branch, `/${order}/accept`), post({ estimated_ready_at: estimatedReadyAt }, send)),
  reject: (branch: number, order: number, reason: string) => data<ManagedOrder>(managerPath(branch, `/${order}/reject`), post({ reason })),
  cancel: (branch: number, order: number, reason: string) => data<ManagedOrder>(managerPath(branch, `/${order}/cancel`), post({ reason })),
  updateEstimatedReady: (branch: number, order: number, estimatedReadyAt: string, reason: string) => data<ManagedOrder>(managerPath(branch, `/${order}/estimated-ready-at`), { method: 'PATCH', body: JSON.stringify({ estimated_ready_at: estimatedReadyAt, reason }) }),

  kitchenOrders: (branch: number, statuses?: string[], page = 1) => request<OrderPage>(kitchenPath(branch, query(statuses, page))),
  /** Every accepted, preparing and ready ticket (this station's, for a station cook) on one page. */
  kitchenActiveOrders: (branch: number) => request<OrderPage>(kitchenPath(branch, query(undefined, 1, { per_page: String(STAFF_PAGE_SIZE) }))),
  kitchenOrder: (branch: number, order: number) => data<ManagedOrder>(kitchenPath(branch, `/${order}`)),
  startPreparation: (branch: number, order: number, send?: Send) => data<ManagedOrder>(kitchenPath(branch, `/${order}/start`), post(undefined, send)),
  /** "completed" works straight from pending: one tap per item. */
  updateItem: (branch: number, order: number, item: number, status: 'in_progress' | 'completed', send: Send = {}) => data<ManagedOrder>(kitchenPath(branch, `/${order}/items/${item}`), { method: 'PATCH', body: JSON.stringify({ status }), keepalive: send.keepalive }),
  /** The kitchen moves the ready time, with a reason; same rules and history as the manager's change. */
  kitchenUpdateEstimatedReady: (branch: number, order: number, estimatedReadyAt: string, reason: string) => data<ManagedOrder>(kitchenPath(branch, `/${order}/estimated-ready-at`), { method: 'PATCH', body: JSON.stringify({ estimated_ready_at: estimatedReadyAt, reason }) }),
  /** Confirms packaging and marks the order ready in one step. */
  packedAndReady: (branch: number, order: number, send?: Send) => data<ManagedOrder>(kitchenPath(branch, `/${order}/ready`), post({ confirm_packaging: true }, send)),
}
