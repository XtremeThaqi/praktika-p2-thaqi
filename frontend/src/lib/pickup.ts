import { request } from './api'

export type PickupOrderOption = {
  group_name_snapshot: string
  choice_name_snapshot: string
  price_delta_cents_snapshot: number
}

export type PickupOrderItem = {
  id: number
  product_name_snapshot: string
  quantity: number
  unit_price_cents: number
  line_total_cents: number
  note: string | null
  options: PickupOrderOption[]
}

export type PickupOrderUser = { id: number; name: string }

export type PickupPayment = {
  status: 'unpaid' | 'paid' | string
  amount_cents: number
  paid_at_utc: string | null
  recorded_by: PickupOrderUser | null
}

export type PickupOrder = {
  id: number
  branch_id: number
  branch: { id: number; name: string; timezone: string } | null
  status: string
  status_version: number
  pickup_mode: 'asap' | 'scheduled'
  requested_pickup_at_utc: string | null
  estimated_ready_at_utc: string | null
  total_cents: number
  server_time_utc: string
  created_at: string
  customer: PickupOrderUser | null
  payment: PickupPayment | null
  items: PickupOrderItem[]
  completed_at_utc: string | null
  completed_by: PickupOrderUser | null
}

export type PickupCode = {
  order_id: number
  status: string
  available: boolean
  used: boolean
  code: string | null
  message: string | null
}

export {
  canHandOverNow,
  handoverLabel,
  formatPickupCode,
  isCompleteCodeEnding,
  isCompletePickupCode,
  normalizeCodeEnding,
  normalizePickupCode,
  pickupCodeFromScan,
  pickupCodeMessage,
} from './pickup-code'

export async function customerPickupCode(orderId: number): Promise<PickupCode> {
  return (await request<{ data: PickupCode }>(`/api/orders/${orderId}/pickup-code`)).data
}

const pickupPath = (branch: number, suffix = '') => `/api/pickup/branches/${branch}${suffix}`
const data = async <T>(url: string, options: RequestInit = {}): Promise<T> => (await request<{ data: T }>(url, options)).data

export const pickupStation = {
  queue: async (branch: number): Promise<PickupOrder[]> =>
    (await request<{ data: PickupOrder[] }>(pickupPath(branch, '/orders'))).data,
  verify: (branch: number, code: string) =>
    data<PickupOrder>(pickupPath(branch, '/verify'), { method: 'POST', body: JSON.stringify({ code }) }),
  handover: (branch: number, order: number, code: string) =>
    data<PickupOrder>(pickupPath(branch, `/orders/${order}/handover`), { method: 'POST', body: JSON.stringify({ code }) }),
  payAndHandover: (branch: number, order: number, code: string) =>
    data<PickupOrder>(pickupPath(branch, `/orders/${order}/handover`), { method: 'POST', body: JSON.stringify({ code, record_payment: true }) }),
  // The order was picked from the ready list, so the code's last four characters confirm it.
  payAndHandoverByEnding: (branch: number, order: number, ending: string) =>
    data<PickupOrder>(pickupPath(branch, `/orders/${order}/handover`), { method: 'POST', body: JSON.stringify({ code_last4: ending, record_payment: true }) }),
}
