export type CustomerNavInput = {
  signedIn: boolean
  isStaff: boolean
  itemCount: number
}

export type CustomerNavActions = {
  signedIn: boolean
  showStaffBranches: boolean
  showCartCount: boolean
  /** The explainer is for newcomers; signed-in customers already know how pickup works. */
  showHowItWorks: boolean
}

/**
 * One source of truth for the customer navigation values the header actually
 * renders. Signed-in customers get staff links only when they belong to a
 * branch, and a zero cart count is not repeated as a badge.
 */
export function customerNavActions({ signedIn, isStaff, itemCount }: CustomerNavInput): CustomerNavActions {
  return {
    signedIn,
    showStaffBranches: signedIn && isStaff,
    showCartCount: itemCount > 0,
    showHowItWorks: !signedIn,
  }
}
