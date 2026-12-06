export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export function orderStatusTone(status: string): StatusTone {
  if (status === 'ready' || status === 'paid') return 'success'
  if (status === 'accepted' || status === 'preparing') return 'info'
  if (status === 'pending') return 'warning'
  if (status === 'rejected' || status === 'cancelled' || status === 'suspended') return 'danger'
  return 'neutral'
}

/** Left border accent for operational order cards. */
export function orderStatusAccent(status: string): string {
  if (status === 'ready') return 'border-l-sofra-success'
  if (status === 'accepted' || status === 'preparing') return 'border-l-sofra-teal'
  if (status === 'pending') return 'border-l-sofra-warning'
  if (status === 'rejected' || status === 'cancelled') return 'border-l-sofra-error'
  return 'border-l-sofra-line'
}

/** A stored status as sentence-case text: "approved" → "Approved", "in_progress" → "In progress". */
export function statusLabel(status: string): string {
  const text = status.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function restaurantStatusTone(status: string): StatusTone {
  if (status === 'approved' || status === 'active') return 'success'
  if (status === 'pending') return 'warning'
  if (status === 'rejected' || status === 'suspended') return 'danger'
  return 'neutral'
}

export function paymentStatusTone(status?: string | null): StatusTone {
  if (status === 'paid') return 'success'
  if (status === 'unpaid') return 'warning'
  return 'neutral'
}
