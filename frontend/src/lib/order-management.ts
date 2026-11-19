import { request } from './api'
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
const query = (statuses?: string[], page = 1) => {
  const params = new URLSearchParams({ page: String(page) })
  if (statuses?.length) params.set('status', statuses.join(','))
  return `?${params.toString()}`
}
const managerPath = (branch: number, suffix = '') => `/api/manage/branches/${branch}/orders${suffix}`
const kitchenPath = (branch: number, suffix = '') => `/api/kitchen/branches/${branch}/orders${suffix}`

export const orderManagement = {
  managerOrders: (branch: number, statuses?: string[], page = 1) => request<OrderPage>(managerPath(branch, query(statuses, page))),
  managerOrder: (branch: number, order: number) => data<ManagedOrder>(managerPath(branch, `/${order}`)),
  accept: (branch: number, order: number, estimatedReadyAt: string) => data<ManagedOrder>(managerPath(branch, `/${order}/accept`), { method: 'POST', body: JSON.stringify({ estimated_ready_at: estimatedReadyAt }) }),
  reject: (branch: number, order: number, reason: string) => data<ManagedOrder>(managerPath(branch, `/${order}/reject`), { method: 'POST', body: JSON.stringify({ reason }) }),
  cancel: (branch: number, order: number, reason: string) => data<ManagedOrder>(managerPath(branch, `/${order}/cancel`), { method: 'POST', body: JSON.stringify({ reason }) }),
  updateEstimatedReady: (branch: number, order: number, estimatedReadyAt: string, reason: string) => data<ManagedOrder>(managerPath(branch, `/${order}/estimated-ready-at`), { method: 'PATCH', body: JSON.stringify({ estimated_ready_at: estimatedReadyAt, reason }) }),

  kitchenOrders: (branch: number, statuses?: string[], page = 1) => request<OrderPage>(kitchenPath(branch, query(statuses, page))),
  kitchenOrder: (branch: number, order: number) => data<ManagedOrder>(kitchenPath(branch, `/${order}`)),
  startPreparation: (branch: number, order: number) => data<ManagedOrder>(kitchenPath(branch, `/${order}/start`), { method: 'POST' }),
  updateItem: (branch: number, order: number, item: number, status: 'in_progress' | 'completed') => data<ManagedOrder>(kitchenPath(branch, `/${order}/items/${item}`), { method: 'PATCH', body: JSON.stringify({ status }) }),
  confirmPackaging: (branch: number, order: number) => data<ManagedOrder>(kitchenPath(branch, `/${order}/packaging`), { method: 'POST' }),
  markReady: (branch: number, order: number) => data<ManagedOrder>(kitchenPath(branch, `/${order}/ready`), { method: 'POST' }),
}
