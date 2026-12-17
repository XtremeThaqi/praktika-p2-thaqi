import type { Membership, Profile } from './api'

export type DemoRole = 'customer' | 'manager' | 'kitchen' | 'pickup' | 'admin'

export const DEMO_ROLES: Array<{ role: DemoRole; label: string; does: string }> = [
  { role: 'customer', label: 'Customer', does: 'Order and follow it live' },
  { role: 'manager', label: 'Manager', does: 'Accept orders, edit the menu' },
  { role: 'kitchen', label: 'Kitchen', does: 'Prepare what was ordered' },
  { role: 'pickup', label: 'Pickup counter', does: 'Check the code, hand over' },
  { role: 'admin', label: 'Admin', does: 'Look around, read only' },
]

/** Where the demo manager, kitchen and pickup counter work, so orders from here reach them. */
export const DEMO_STAFF_BRANCH = { restaurantSlug: 'demo-pizzeria-ardhi', branchSlug: 'qender', label: 'Demo Pizzeria Ardhi, Qendër (Lipjan)' }

export function isDemoStaffBranch(restaurantSlug: string | undefined, branchSlug: string | undefined): boolean {
  return restaurantSlug === DEMO_STAFF_BRANCH.restaurantSlug && branchSlug === DEMO_STAFF_BRANCH.branchSlug
}

/** Set when the site is built as the public demo. The server has its own switch, SOFRA_DEMO_MODE. */
export function isDemoSite(flag: unknown): boolean {
  return flag === 'true'
}

/** The branch the demo story happens in: the first one this account works at in that role. */
function demoBranch(memberships: Membership[], role: DemoRole): number | null {
  const ids = memberships.filter((membership) => membership.role === role).map((membership) => membership.branch_id)
  return ids.length > 0 ? Math.min(...ids) : null
}

/** Where each role starts, so a visitor lands on the screen worth seeing. A customer sent here from the cart goes back to it. */
export function demoStartPath(role: DemoRole, profile: Pick<Profile, 'memberships'>, customerPath: string): string {
  if (role === 'customer') return customerPath === '/account' ? '/menu' : customerPath
  if (role === 'admin') return '/admin/overview'
  const branch = demoBranch(profile.memberships, role)
  if (branch === null) return '/account'
  if (role === 'manager') return `/manage/branches/${branch}/orders`
  return role === 'kitchen' ? `/kitchen/branches/${branch}/orders` : `/pickup/branches/${branch}`
}
