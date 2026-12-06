// Pure helpers for the manager's staff screen. No imports, so the unit tests can load it directly.

export type StaffRole = 'manager' | 'kitchen' | 'pickup'

export type StaffMember = {
  id: number
  user: { id: number; name: string; email: string }
  station_id: number | null
  station: { id: number; name: string } | null
  role: StaffRole
  is_active: boolean
}

const roleOrder: StaffRole[] = ['manager', 'kitchen', 'pickup']

const roleLabels: Record<StaffRole, string> = {
  manager: 'Manager',
  kitchen: 'Kitchen',
  pickup: 'Pickup counter',
}

export function roleLabel(role: StaffRole): string {
  return roleLabels[role] ?? role
}

/** Managers add kitchen and pickup staff; only a platform administrator can make someone a manager. */
export function assignableRoles(isAdmin: boolean): StaffRole[] {
  return isAdmin ? ['kitchen', 'pickup', 'manager'] : ['kitchen', 'pickup']
}

/**
 * Whether the signed-in person may change this membership. Mirrors the API:
 * nobody edits their own access, and only administrators change a manager.
 */
export function canEditMember(member: StaffMember, viewer: { id: number; isAdmin: boolean }): boolean {
  if (viewer.isAdmin) return true
  if (member.user.id === viewer.id) return false
  return member.role !== 'manager'
}

/** Active people first, then managers, kitchen and pickup, then by name. */
export function sortRoster(members: StaffMember[]): StaffMember[] {
  return [...members].sort((a, b) =>
    Number(b.is_active) - Number(a.is_active)
    || roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role)
    || a.user.name.localeCompare(b.user.name, undefined, { sensitivity: 'base' })
    || a.id - b.id)
}

export function rosterSummary(members: StaffMember[]): string {
  const active = members.filter((member) => member.is_active).length
  const inactive = members.length - active
  const people = `${active} active ${active === 1 ? 'person' : 'people'}`
  return inactive > 0 ? `${people} · ${inactive} inactive` : people
}

/** A light check before sending; the API makes the real decision. */
export function staffEmailError(value: string): string {
  const email = value.trim()
  if (!email) return 'Enter the email address the person registered with.'
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address, like name@example.com.'
  return ''
}
