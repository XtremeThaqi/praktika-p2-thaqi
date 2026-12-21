import type { Profile } from './api'
import { demoStartPath, type DemoRole } from './demo.ts'

export const DEFAULT_AFTER_AUTH = '/account'

const BASE = 'http://sofra.invalid'

/**
 * Where to send a customer after sign-in or registration. Only same-app paths
 * (such as "/cart") are accepted; anything that could leave the site falls back
 * to the account page: protocol-relative "//host", backslash tricks ("/\host"),
 * absolute URLs, "javascript:" and other schemes, and control characters.
 */
export function safeAfterAuthPath(from: unknown): string {
  if (typeof from !== 'string' || from.length === 0 || from.length > 2048) return DEFAULT_AFTER_AUTH
  if (!from.startsWith('/') || from.startsWith('//')) return DEFAULT_AFTER_AUTH
  // Browsers treat "\" like "/" in URLs, and strip tabs and newlines, so "/\evil.com" or "/\t/evil.com" become "//evil.com".
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(from)) return DEFAULT_AFTER_AUTH
  let url: URL
  try { url = new URL(from, BASE) } catch { return DEFAULT_AFTER_AUTH }
  if (url.origin !== BASE) return DEFAULT_AFTER_AUTH
  const path = `${url.pathname}${url.search}${url.hash}`
  // Never bounce back to the sign-in pages themselves.
  return path === '/login' || path === '/register' ? DEFAULT_AFTER_AUTH : path
}

type Signer = Pick<Profile, 'is_platform_admin' | 'memberships'>

const STAFF_AREA = /^\/(?:admin|manage|kitchen|pickup)(?:[/?#]|$)/
const BRANCH_AREA = /^\/(manage|kitchen|pickup)\/branches\/(\d+)(?:[/?#]|$)/
const AREA_ROLE = { manage: 'manager', kitchen: 'kitchen', pickup: 'pickup' } as const

export function isStaffArea(path: string): boolean {
  return STAFF_AREA.test(path)
}

// Mirrors the API's BranchPolicy.
export function canOpenAfterSignIn(path: string, profile: Signer): boolean {
  if (!isStaffArea(path)) return true
  if (profile.is_platform_admin) return true
  const match = BRANCH_AREA.exec(path)
  if (!match) return false
  const role = AREA_ROLE[match[1] as keyof typeof AREA_ROLE]
  const branchId = Number(match[2])
  return profile.memberships.some((membership) => membership.branch_id === branchId && membership.role === role)
}

// A demo staff role goes back only to a staff screen, so it isn't left on the cart or a menu.
// The demo admin always starts on the admin overview, wherever sign-in was opened from.
export function afterSignInPath(profile: Signer, from: unknown, demoRole?: DemoRole | null): string {
  const requested = safeAfterAuthPath(from)
  const back = requested !== DEFAULT_AFTER_AUTH && canOpenAfterSignIn(requested, profile) ? requested : null
  if (!demoRole) return back ?? DEFAULT_AFTER_AUTH
  if (demoRole === 'admin') return demoStartPath(demoRole, profile, DEFAULT_AFTER_AUTH)
  if (back && (demoRole === 'customer' || isStaffArea(back))) return back
  return demoStartPath(demoRole, profile, DEFAULT_AFTER_AUTH)
}
