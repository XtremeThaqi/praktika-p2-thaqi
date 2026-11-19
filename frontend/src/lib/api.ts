export type HealthResponse = { status: 'ok'; service: string }
export type Membership = { branch_id: number; branch_name: string; restaurant_id: number; restaurant_name: string; role: 'manager' | 'kitchen' | 'pickup'; station_id?: number | null; station_name?: string | null }
export type Profile = { id: number; name: string; email: string; is_platform_admin: boolean; memberships: Membership[] }
export type StaffBranch = { id: number; name: string; city: string; status: string; restaurant: { id: number; name: string }; role: string }
export type StaffBranchContext = StaffBranch & { timezone: string; default_prep_minutes: number }

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

export class ApiError extends Error {
  status: number
  fields: Record<string, string[]>
  constructor(status: number, message: string, fields: Record<string, string[]> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

function xsrfToken(): string | undefined {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='))
  return cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : undefined
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (options.method && options.method !== 'GET') {
    const token = xsrfToken()
    if (token) headers.set('X-XSRF-TOKEN', token)
  }
  let response: Response
  try { response = await fetch(`${apiBaseUrl}${path}`, { ...options, headers, credentials: 'include' }) }
  catch { throw new ApiError(0, 'The server could not be reached. Check that the API is running.') }
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') window.dispatchEvent(new Event('sofra:session-expired'))
    const body = await response.json().catch(() => ({}))
    throw new ApiError(response.status, typeof body.message === 'string' && body.message.trim() ? body.message : `Request failed (HTTP ${response.status}).`, body.errors || {})
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

async function csrf(): Promise<void> { await request('/sanctum/csrf-cookie') }
export async function ensureCsrf(): Promise<void> { if (!xsrfToken()) await csrf() }

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await request<HealthResponse>('/api/health', { signal })
  if (data.status !== 'ok' || typeof data.service !== 'string') throw new Error('The API returned an unexpected health response.')
  return data
}

export async function me(): Promise<Profile> { return (await request<{ data: Profile }>('/api/auth/me')).data }
export async function updateProfile(name: string): Promise<Profile> {
  await csrf()
  return (await request<{ data: Profile }>('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ name }) })).data
}
export async function login(email: string, password: string): Promise<Profile> {
  await csrf()
  return (await request<{ data: Profile }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })).data
}
export async function register(name: string, email: string, password: string, password_confirmation: string): Promise<Profile> {
  await csrf()
  return (await request<{ data: Profile }>('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password, password_confirmation }) })).data
}
export async function logout(): Promise<void> {
  await csrf()
  try { await request('/api/auth/logout', { method: 'POST' }) }
  catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error }
}
export async function staffBranches(): Promise<StaffBranch[]> { return (await request<{ data: StaffBranch[] }>('/api/staff/branches')).data }
export async function staffBranchContext(branchId: number): Promise<StaffBranchContext> { return (await request<{ data: StaffBranchContext }>(`/api/staff/branches/${branchId}/context`)).data }

export type OrderLineInput = { product_id: number; choice_ids: number[]; quantity: number; note?: string | null }
export type CustomerOrder = { id: number; branch_id: number; status: string; pickup_mode: 'asap' | 'scheduled'; requested_pickup_at_utc: string | null; total_cents: number; items: Array<{ product_name_snapshot: string; quantity: number; unit_price_cents: number; line_total_cents: number; note?: string | null; options: Array<{ choice_name_snapshot: string }> }> }
export async function createOrder(input: { branch_id: number; pickup_mode: 'asap' | 'scheduled'; scheduled_slot_start?: string; expected_total_cents: number; lines: OrderLineInput[] }, idempotencyKey: string): Promise<CustomerOrder> {
  await csrf()
  return (await request<{ data: CustomerOrder }>('/api/orders', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(input) })).data
}
export async function customerOrders(): Promise<CustomerOrder[]> { return (await request<{ data: { data: CustomerOrder[] } }>('/api/orders')).data.data }
export async function pickupSlots(branchId: number, date: string): Promise<Array<{ starts_at: string; ends_at: string; remaining: number; available: boolean }>> { return (await request<{ data: Array<{ starts_at: string; ends_at: string; remaining: number; available: boolean }> }>(`/api/public/branches/${branchId}/pickup-slots?date=${encodeURIComponent(date)}`)).data }
