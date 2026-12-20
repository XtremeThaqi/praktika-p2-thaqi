import { serverWake } from './server-wake.ts'

export type HealthResponse = { status: 'ok'; service: string }
export type Membership = { branch_id: number; branch_name: string; restaurant_id: number; restaurant_name: string; role: 'manager' | 'kitchen' | 'pickup'; station_id?: number | null; station_name?: string | null }
export type Profile = { id: number; name: string; email: string; is_platform_admin: boolean; memberships: Membership[] }
export type StaffBranch = { id: number; name: string; city: string; status: string; restaurant: { id: number; name: string }; role: string }
export type StaffBranchContext = StaffBranch & { timezone: string; default_prep_minutes: number }
export type CustomerNotification = { id: string; title: string; message: string; kind: string; order_id: number | null; estimated_ready_at_utc: string | null; tracking_path: string | null; read_at: string | null; created_at: string }

// `?.` lets the Node tests import this file, where Vite's import.meta.env does not exist.
const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || `${window.location.protocol}//${window.location.hostname}:8000`).replace(/\/$/, '')

/** Shown when the API still refuses the CSRF token after one fresh token and one retry. */
export const SESSION_EXPIRED_MESSAGE = 'Your session expired. Please try again.'

export class ApiError extends Error {
  status: number
  fields: Record<string, string[]>
  code: string | null
  constructor(status: number, message: string, fields: Record<string, string[]> = {}, code: string | null = null) {
    super(message)
    this.status = status
    this.fields = fields
    this.code = code
  }
}

function xsrfToken(): string | undefined {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='))
  return cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : undefined
}

function changesState(method: string | undefined): boolean {
  return method !== undefined && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())
}

async function send(path: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (changesState(options.method)) {
    const token = xsrfToken()
    if (token) headers.set('X-XSRF-TOKEN', token)
  }
  const answered = serverWake.begin()
  try { return await fetch(`${apiBaseUrl}${path}`, { ...options, headers, credentials: 'include' }) }
  catch { throw new ApiError(0, 'The server could not be reached. Check that the API is running.') }
  finally { answered() }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response = await send(path, options)
  // 419: the XSRF-TOKEN cookie no longer matches the server's session (it expired,
  // was cleared, or the demo was reset). Laravel rejects it before doing anything,
  // so it is safe to fetch a fresh token and send the same request once more.
  if (response.status === 419 && changesState(options.method)) {
    await freshCsrf()
    response = await send(path, options)
    if (response.status === 419) throw new ApiError(419, SESSION_EXPIRED_MESSAGE)
  }
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') window.dispatchEvent(new Event('sofra:session-expired'))
    const body = await response.json().catch(() => ({}))
    throw new ApiError(response.status, typeof body.message === 'string' && body.message.trim() ? body.message : `Request failed (HTTP ${response.status}).`, body.errors || {}, typeof body.code === 'string' ? body.code : null)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

let csrfRequest: Promise<void> | null = null
async function csrf(): Promise<void> { await request('/sanctum/csrf-cookie') }
/** Always asks the API for a new XSRF-TOKEN cookie; overlapping callers share one request. */
function freshCsrf(): Promise<void> {
  csrfRequest ??= csrf().finally(() => { csrfRequest = null })
  return csrfRequest
}
/** Fetches an XSRF-TOKEN cookie only when there is none. A stale one is caught by the 419 retry in request(). */
export async function ensureCsrf(): Promise<void> {
  if (xsrfToken()) return
  await freshCsrf()
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await request<HealthResponse>('/api/health', { signal })
  if (data.status !== 'ok' || typeof data.service !== 'string') throw new Error('The API returned an unexpected health response.')
  return data
}

/** The signed-in user, or null for a guest (the API answers 200 with `data: null`). */
export async function me(): Promise<Profile | null> { return (await request<{ data: Profile | null }>('/api/auth/me')).data ?? null }
export async function updateProfile(name: string): Promise<Profile> {
  await ensureCsrf()
  return (await request<{ data: Profile }>('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ name }) })).data
}
// Signing in, registering and signing out start from a fresh token: an XSRF-TOKEN cookie
// left from an earlier session may belong to a session the server no longer has.
export async function login(email: string, password: string): Promise<Profile> {
  await freshCsrf()
  return (await request<{ data: Profile }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })).data
}
export async function demoLogin(role: string): Promise<Profile> {
  await freshCsrf()
  return (await request<{ data: Profile }>('/api/auth/demo-login', { method: 'POST', body: JSON.stringify({ role }) })).data
}
export async function register(name: string, email: string, password: string, password_confirmation: string): Promise<Profile> {
  await freshCsrf()
  return (await request<{ data: Profile }>('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password, password_confirmation }) })).data
}
export async function logout(): Promise<void> {
  await freshCsrf()
  try { await request('/api/auth/logout', { method: 'POST' }) }
  catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error }
}
export async function staffBranches(): Promise<StaffBranch[]> { return (await request<{ data: StaffBranch[] }>('/api/staff/branches')).data }
export async function staffBranchContext(branchId: number): Promise<StaffBranchContext> { return (await request<{ data: StaffBranchContext }>(`/api/staff/branches/${branchId}/context`)).data }

export type OrderLineInput = { product_id: number; choice_ids: number[]; quantity: number; note?: string | null }
export type CustomerOrder = { id: number; branch_id: number; status: string; pickup_mode: 'asap' | 'scheduled'; requested_pickup_at_utc: string | null; total_cents: number; items: Array<{ product_name_snapshot: string; quantity: number; unit_price_cents: number; line_total_cents: number; note?: string | null; options: Array<{ choice_name_snapshot: string }> }> }
export type CustomerOrderOption = {
  group_name_snapshot: string
  choice_name_snapshot: string
  price_delta_cents_snapshot: number
}
export type CustomerOrderItem = {
  id: number
  product_name_snapshot: string
  quantity: number
  unit_price_cents: number
  line_total_cents: number
  note: string | null
  options: CustomerOrderOption[]
}
export type CustomerOrderStatusHistory = {
  version: number
  from_status: string | null
  to_status: string
  reason: string | null
  changed_at_utc: string
}
export type CustomerOrderReadyTimeHistory = {
  previous_ready_at_utc: string | null
  new_ready_at_utc: string
  reason: string
  changed_at_utc: string
}
export type CustomerOrderOpeningHour = { weekday: number; opens_at: string; closes_at: string; closes_next_day: boolean }
/**
 * Branch details on a customer order. The address, phone and opening hours are
 * sent only by the order detail (and cancel) routes; missing values are null.
 */
export type CustomerOrderBranch = {
  id: number
  name: string
  city: string
  timezone: string
  pickup_instructions: string | null
  address_line_1?: string | null
  address_line_2?: string | null
  postal_code?: string | null
  contact_phone?: string | null
  opening_hours?: CustomerOrderOpeningHour[] | null
}
export type CustomerOrderDetail = {
  id: number
  branch_id: number
  /** The branch's restaurant. Sent by the list and detail routes since Phase 5b. */
  restaurant?: { id: number; name: string } | null
  branch: CustomerOrderBranch | null
  pickup_mode: 'asap' | 'scheduled'
  requested_pickup_at_utc: string | null
  estimated_ready_at_utc: string | null
  preparation_started_at_utc: string | null
  status: string
  status_version: number
  /** Whether the customer may still cancel; the cancel route enforces the same rule. Since Phase 6a. */
  can_cancel?: boolean
  total_cents: number
  server_time_utc: string
  created_at: string
  payment: { status: string } | null
  items: CustomerOrderItem[]
  status_history: CustomerOrderStatusHistory[]
  ready_time_history: CustomerOrderReadyTimeHistory[]
}
export async function createOrder(input: { branch_id: number; pickup_mode: 'asap' | 'scheduled'; scheduled_slot_start?: string; expected_total_cents: number; lines: OrderLineInput[] }, idempotencyKey: string): Promise<CustomerOrder> {
  await csrf()
  return (await request<{ data: CustomerOrder }>('/api/orders', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(input) })).data
}
export async function customerOrders(): Promise<CustomerOrderDetail[]> { return (await request<{ data: { data: CustomerOrderDetail[] } }>('/api/orders')).data.data }
export async function customerOrder(orderId: number): Promise<CustomerOrderDetail> { return (await request<{ data: CustomerOrderDetail }>(`/api/orders/${orderId}`)).data }
/** Cancel a pending order. A 409 means the order is no longer pending. */
export async function cancelCustomerOrder(orderId: number): Promise<CustomerOrderDetail> {
  await csrf()
  return (await request<{ data: CustomerOrderDetail }>(`/api/orders/${orderId}/cancel`, { method: 'POST' })).data
}
export async function customerNotifications(): Promise<{ items: CustomerNotification[]; unreadCount: number }> {
  const response = await request<{ data: CustomerNotification[]; meta: { unread_count: number } }>('/api/notifications')
  return { items: response.data, unreadCount: response.meta.unread_count }
}
export async function notificationUnreadCount(): Promise<number> {
  return (await request<{ data: { unread_count: number } }>('/api/notifications/unread-count')).data.unread_count
}
export async function markNotificationRead(id: string): Promise<CustomerNotification> {
  return (await request<{ data: CustomerNotification }>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' })).data
}
export async function pickupSlots(branchId: number, date: string, signal?: AbortSignal): Promise<Array<{ starts_at: string; ends_at: string; remaining: number; available: boolean }>> { return (await request<{ data: Array<{ starts_at: string; ends_at: string; remaining: number; available: boolean }> }>(`/api/public/branches/${branchId}/pickup-slots?date=${encodeURIComponent(date)}`, { signal })).data }
