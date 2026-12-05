import { CUSTOMER_STATUS_LABELS as names } from './customer-display.ts'

export type ProgressStageKey = 'placed' | 'accepted' | 'preparing' | 'ready' | 'collected'

export type ProgressStage = {
  key: ProgressStageKey
  label: string
  description: string
}

export type ProgressStageState = ProgressStage & {
  state: 'complete' | 'current' | 'upcoming'
  changedAt: string | null
}

export type OrderProgress = {
  stages: ProgressStageState[]
  currentKey: ProgressStageKey
  terminal: 'rejected' | 'cancelled' | null
}

/** Screen-reader wording for a stage's visual state. */
export function stageStateLabel(state: ProgressStageState['state']): string {
  if (state === 'complete') return 'Completed'
  if (state === 'current') return 'Current step'
  return 'Upcoming'
}

export const ORDER_PROGRESS_STAGES: ProgressStage[] = [
  { key: 'placed', label: names.pending, description: 'We received your order.' },
  { key: 'accepted', label: names.accepted, description: 'The restaurant accepted your order.' },
  { key: 'preparing', label: names.preparing, description: 'Your dishes are being prepared.' },
  { key: 'ready', label: names.ready, description: 'Collect your order at the counter.' },
  { key: 'collected', label: names.completed, description: 'Your order has been handed over.' },
]

const stageStatus: Record<ProgressStageKey, string> = {
  placed: 'pending',
  accepted: 'accepted',
  preparing: 'preparing',
  ready: 'ready',
  collected: 'completed',
}

const statusIndex: Record<string, number> = {
  pending: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
  completed: 4,
}

export type StatusHistoryEntry = { to_status: string; changed_at_utc: string }

/**
 * Map the real order statuses to the five customer-facing stages.
 * Rejected and cancelled orders stop at the last stage they genuinely reached.
 */
export function orderProgress(status: string, history: StatusHistoryEntry[] = []): OrderProgress {
  const terminal = status === 'rejected' || status === 'cancelled' ? status : null
  let reached = statusIndex[status] ?? 0
  if (terminal) {
    const prior = history
      .map((entry) => statusIndex[entry.to_status])
      .filter((index) => index !== undefined)
    reached = prior.length ? Math.max(...prior) : 0
  }

  const stages = ORDER_PROGRESS_STAGES.map((stage, index) => {
    const changedAt = history.find((entry) => entry.to_status === stageStatus[stage.key])?.changed_at_utc ?? null
    let state: ProgressStageState['state'] = 'upcoming'
    if (status === 'completed') state = 'complete'
    else if (index < reached) state = 'complete'
    else if (index === reached && !terminal) state = 'current'
    else if (index === reached && terminal) state = 'complete'
    return { ...stage, state, changedAt }
  })

  return {
    stages,
    currentKey: status === 'completed' ? 'collected' : ORDER_PROGRESS_STAGES[Math.min(reached, 4)].key,
    terminal,
  }
}
