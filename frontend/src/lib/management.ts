import { request } from './api'
import type { AdminOverview } from './admin-overview'
import type { AdminUser } from './admin-users'
import type { BranchOverview } from './branch-overview'
import type { AdminCategory } from './business-categories'
import type { BranchReport } from './reports'
import type { StaffMember, StaffRole } from './staff-roster'

export type Category = { id: number; name: string; slug: string }
export type Restaurant = { id: number; business_category_id: number; category: Category | null; name: string; slug: string; description: string | null; contact_email: string | null; contact_phone: string | null; status: 'pending' | 'approved' | 'rejected' | 'suspended'; approved_by: number | null; approved_at: string | null; branches_count: number; branches?: { id: number; name: string; city: string; status: string }[] }
export type Branch = { id: number; restaurant_id: number; restaurant: { id: number; name: string; status: string }; name: string; slug: string; address_line_1: string; address_line_2: string | null; city: string; postal_code: string | null; contact_email: string | null; contact_phone: string | null; latitude: string | null; longitude: string | null; pickup_instructions: string | null; timezone: string; default_prep_minutes: number; max_pickup_orders_per_slot: number; slot_interval_minutes: number; advance_booking_days: number; pickup_enabled: boolean; status: 'active' | 'suspended'; accepts_new_pickup_orders: boolean }
export type Interval = { weekday: number; opens_at: string; closes_at: string; closes_next_day: boolean }
export type PickupSettings = Pick<Branch, 'pickup_enabled' | 'max_pickup_orders_per_slot' | 'slot_interval_minutes' | 'advance_booking_days' | 'default_prep_minutes'>
type Data<T> = { data: T }
type Page<T> = Data<T[]> & { meta: { current_page: number; last_page: number; total: number } }

export const management = {
  adminOverview: async () => (await request<Data<AdminOverview>>('/api/admin/overview')).data,
  users: (query: string) => request<Page<AdminUser>>(`/api/admin/users${query ? `?${query}` : ''}`),
  suspendUser: async (id: number, reason: string) => (await request<Data<AdminUser>>(`/api/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ reason }) })).data,
  reactivateUser: async (id: number) => (await request<Data<AdminUser>>(`/api/admin/users/${id}/reactivate`, { method: 'POST' })).data,
  allCategories: async () => (await request<Data<AdminCategory[]>>('/api/admin/categories')).data,
  createCategory: async (body: { name: string; slug: string; description: string | null }) => (await request<Data<AdminCategory>>('/api/admin/categories', { method: 'POST', body: JSON.stringify(body) })).data,
  updateCategory: async (id: number, body: Partial<{ name: string; slug: string; description: string | null; is_active: boolean }>) => (await request<Data<AdminCategory>>(`/api/admin/categories/${id}`, { method: 'PATCH', body: JSON.stringify(body) })).data,
  categories: async () => (await request<Data<Category[]>>('/api/admin/business-categories')).data,
  restaurants: (query: URLSearchParams) => request<Page<Restaurant>>(`/api/admin/restaurants?${query}`),
  restaurant: async (id: number) => (await request<Data<Restaurant>>(`/api/admin/restaurants/${id}`)).data,
  createRestaurant: async (body: object) => (await request<Data<Restaurant>>('/api/admin/restaurants', { method: 'POST', body: JSON.stringify(body) })).data,
  updateRestaurant: async (id: number, body: object) => (await request<Data<Restaurant>>(`/api/admin/restaurants/${id}`, { method: 'PATCH', body: JSON.stringify(body) })).data,
  restaurantAction: async (id: number, action: string, reason?: string) => (await request<Data<Restaurant>>(`/api/admin/restaurants/${id}/${action}`, { method: 'POST', body: reason ? JSON.stringify({ reason }) : undefined })).data,
  createBranch: async (restaurantId: number, body: object) => (await request<Data<Branch>>(`/api/admin/restaurants/${restaurantId}/branches`, { method: 'POST', body: JSON.stringify(body) })).data,
  branch: async (id: number) => (await request<Data<Branch>>(`/api/manage/branches/${id}`)).data,
  updateBranch: async (id: number, body: object) => (await request<Data<Branch>>(`/api/manage/branches/${id}`, { method: 'PATCH', body: JSON.stringify(body) })).data,
  branchAction: async (id: number, action: string, reason?: string) => (await request<Data<Branch>>(`/api/admin/branches/${id}/${action}`, { method: 'POST', body: reason ? JSON.stringify({ reason }) : undefined })).data,
  hours: async (id: number) => (await request<Data<Interval[]>>(`/api/manage/branches/${id}/opening-hours`)).data,
  saveHours: async (id: number, intervals: Interval[]) => (await request<Data<Interval[]>>(`/api/manage/branches/${id}/opening-hours`, { method: 'PUT', body: JSON.stringify({ intervals }) })).data,
  settings: async (id: number) => (await request<Data<PickupSettings>>(`/api/manage/branches/${id}/pickup-settings`)).data,
  saveSettings: async (id: number, body: PickupSettings) => (await request<Data<PickupSettings>>(`/api/manage/branches/${id}/pickup-settings`, { method: 'PUT', body: JSON.stringify(body) })).data,
  staff: async (id: number) => (await request<Data<StaffMember[]>>(`/api/staff/branches/${id}/memberships`)).data,
  addStaff: async (id: number, body: { email: string; role: StaffRole; station_id: number | null }) => (await request<Data<{ id: number }>>(`/api/staff/branches/${id}/memberships`, { method: 'POST', body: JSON.stringify(body) })).data,
  updateStaff: async (id: number, membershipId: number, body: { role?: StaffRole; is_active?: boolean; station_id?: number | null }, send: { keepalive?: boolean } = {}) => (await request<Data<{ id: number }>>(`/api/staff/branches/${id}/memberships/${membershipId}`, { method: 'PATCH', body: JSON.stringify(body), keepalive: send.keepalive })).data,
  overview: async (id: number) => (await request<Data<BranchOverview>>(`/api/manage/branches/${id}/overview`)).data,
  reports: async (id: number, from: string, to: string) => (await request<Data<BranchReport>>(`/api/manage/branches/${id}/reports?${new URLSearchParams({ from, to }).toString()}`)).data,
}
