/** One-tap reasons for rejecting or cancelling an order. Each is long enough for the API's 8-character minimum. */
export const ORDER_QUICK_REASONS = ['Too busy', 'Item sold out', 'Closing soon'] as const

export const REASON_MIN = 8
export const REASON_MAX = 500

/**
 * The reason sent to the API, or the problem to show. A picked quick reason
 * stands on its own, so the typed details become optional.
 */
export function actionReason(quick: string | null, details: string, quickOffered = quick !== null): { reason: string } | { error: string } {
  const typed = details.trim()
  const reason = quick ? (typed ? `${quick}: ${typed}` : quick) : typed
  if (!quick && reason.length < REASON_MIN) return { error: quickOffered ? 'Pick a reason or write one of at least 8 characters.' : 'Write a reason of at least 8 characters.' }
  if (reason.length > REASON_MAX) return { error: 'Keep the reason under 500 characters.' }
  return { reason }
}
