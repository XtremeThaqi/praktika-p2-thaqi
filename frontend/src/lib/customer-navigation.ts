export type CustomerNavInput = {
  signedIn: boolean
  isStaff: boolean
  itemCount: number
  /** The current path; staff workspaces get a header without customer links. */
  pathname?: string
}

export type CustomerNavActions = {
  signedIn: boolean
  showStaffBranches: boolean
  showCartCount: boolean
  /** The explainer is for newcomers; signed-in customers already know how pickup works. */
  showHowItWorks: boolean
  /** Menus, Your orders, notifications and Cart: hidden on staff workspaces. */
  showCustomerLinks: boolean
  afterSignIn: '/cart' | null
}

/** Kitchen, pickup, manager and administrator screens. */
export function isStaffPath(pathname: string): boolean {
  return /^\/(kitchen|pickup|manage|admin)(\/|$)/.test(pathname)
}

/**
 * One source of truth for the customer navigation values the header actually
 * renders. Signed-in customers get staff links only when they belong to a
 * branch, and a zero cart count is not repeated as a badge.
 */
export function customerNavActions({ signedIn, isStaff, itemCount, pathname = '/' }: CustomerNavInput): CustomerNavActions {
  const staffScreen = signedIn && isStaffPath(pathname)
  return {
    signedIn,
    showStaffBranches: signedIn && isStaff,
    showCartCount: itemCount > 0 && !staffScreen,
    showHowItWorks: !signedIn,
    showCustomerLinks: !staffScreen,
    afterSignIn: !signedIn && itemCount > 0 ? '/cart' : null,
  }
}

/** The footer's "Browse without an account…" note and cart link are for visitors and customers, not staff. */
export function showCustomerFooter({ isStaff }: { isStaff: boolean }): boolean {
  return !isStaff
}
