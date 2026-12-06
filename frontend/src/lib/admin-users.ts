// Pure helpers for the administrator's user accounts screen. No imports, so unit tests can load it.

export type AdminUserMembership = { branch_id: number; branch_name: string | null; restaurant_name: string | null; role: 'manager' | 'kitchen' | 'pickup' }

export type AdminUser = {
  id: number
  name: string
  email: string
  is_platform_admin: boolean
  suspended_at: string | null
  created_at: string | null
  memberships: AdminUserMembership[]
}

export type UserFilters = { search: string; status: '' | 'active' | 'suspended'; type: '' | 'customer' | 'staff' | 'admin'; page: number }

const roleNames = { manager: 'Manager', kitchen: 'Kitchen', pickup: 'Pickup counter' } as const

/** What the account is, in one word: administrator, staff or customer. */
export function accountKind(user: AdminUser): 'Administrator' | 'Staff' | 'Customer' {
  if (user.is_platform_admin) return 'Administrator'
  return user.memberships.length > 0 ? 'Staff' : 'Customer'
}

/** "Manager · Qendër (Demo Pizzeria Ardhi)" for each active branch role. */
export function membershipLabels(user: AdminUser): string[] {
  return user.memberships.map((membership) => {
    const place = membership.branch_name ?? `Branch ${membership.branch_id}`
    return `${roleNames[membership.role] ?? membership.role} · ${place}${membership.restaurant_name ? ` (${membership.restaurant_name})` : ''}`
  })
}

/** Why the screen offers no suspend button for this account, or null when it does. */
export function suspendBlockedReason(user: AdminUser, viewerId: number): string | null {
  if (user.id === viewerId) return 'This is your account.'
  if (user.is_platform_admin) return 'Administrators cannot be suspended here.'
  return null
}

/** The query string for the list, leaving out empty filters and page 1. */
export function userQuery(filters: UserFilters): string {
  const query = new URLSearchParams()
  if (filters.search.trim()) query.set('search', filters.search.trim())
  if (filters.status) query.set('status', filters.status)
  if (filters.type) query.set('type', filters.type)
  if (filters.page > 1) query.set('page', String(filters.page))
  return query.toString()
}

export function resultsLabel(total: number): string {
  return `${total} ${total === 1 ? 'account' : 'accounts'}`
}
