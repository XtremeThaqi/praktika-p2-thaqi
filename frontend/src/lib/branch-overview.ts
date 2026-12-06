// Pure helpers for the branch overview ("Përmbledhja"). No imports, so unit tests can load it.

export type OverviewCounts = { waiting: number; accepted: number; preparing: number; ready: number; late: number; completed_today: number }

export type NextPickup = {
  id: number
  status: 'accepted' | 'preparing' | 'ready'
  customer_name: string | null
  pickup_mode: 'asap' | 'scheduled' | string
  requested_pickup_at_utc: string | null
  estimated_ready_at_utc: string | null
  item_count: number
  late: boolean
}

export type BranchOverview = {
  branch: { id: number; name: string; restaurant_name: string | null; status: string; timezone: string; accepts_orders: boolean; open_now: boolean | null }
  counts: OverviewCounts
  next_pickups: NextPickup[]
  access: { kitchen: boolean; pickup: boolean }
  server_time_utc: string
}

export type OverviewTile = { key: keyof OverviewCounts; label: string; value: number; detail: string; tone: 'warning' | 'info' | 'success' | 'danger' | 'neutral'; emphasis: boolean }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** The four live figures, then completions. Only figures that need someone are emphasised. */
export function overviewTiles(counts: OverviewCounts): OverviewTile[] {
  return [
    { key: 'waiting', label: 'Waiting to accept', value: counts.waiting, detail: counts.waiting ? 'Accept or reject these first.' : 'Nothing waiting.', tone: 'warning', emphasis: counts.waiting > 0 },
    { key: 'preparing', label: 'In the kitchen', value: counts.accepted + counts.preparing, detail: `${counts.accepted} not started · ${counts.preparing} preparing`, tone: 'info', emphasis: false },
    { key: 'ready', label: 'Ready for pickup', value: counts.ready, detail: counts.ready ? 'Waiting at the counter.' : 'None at the counter.', tone: 'success', emphasis: false },
    { key: 'late', label: 'Late', value: counts.late, detail: counts.late ? 'Past their ready time and not ready yet.' : 'Everything is on time.', tone: 'danger', emphasis: counts.late > 0 },
    { key: 'completed_today', label: 'Collected today', value: counts.completed_today, detail: 'Handed over since midnight.', tone: 'neutral', emphasis: false },
  ]
}

/** One sentence for screen readers and the page header: what needs doing now. */
export function attentionSummary(counts: OverviewCounts): string {
  const parts: string[] = []
  if (counts.waiting) parts.push(`${plural(counts.waiting, 'order', 'orders')} waiting to be accepted`)
  if (counts.late) parts.push(`${plural(counts.late, 'order', 'orders')} running late`)
  if (counts.ready) parts.push(`${plural(counts.ready, 'order', 'orders')} ready at the counter`)
  if (!parts.length) return counts.accepted + counts.preparing ? 'Nothing needs you right now. The kitchen is working through its orders.' : 'Nothing needs you right now.'
  return `${parts.join(', ')}.`.replace(/^./, (first) => first.toUpperCase())
}

/** "12:40" in the branch's own timezone, with the date ("4 Dec, 19:37") when it is not the same day as now. Null when unknown. */
export function clockTime(iso: string | null, timeZone: string, nowIso?: string): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }).format(date)
  const now = nowIso ? new Date(nowIso) : null
  if (!now || Number.isNaN(now.getTime())) return time
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone })
  const dayOf = (value: Date) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(value)
  return dayOf(date) === dayOf(now) ? time : `${day.format(date)}, ${time}`
}

/** When the order should be ready, as shown in the next pickups list. */
export function pickupWhen(order: NextPickup, timeZone: string, nowIso?: string): string {
  const ready = clockTime(order.estimated_ready_at_utc, timeZone, nowIso)
  if (order.status === 'ready') return ready ? `Ready since about ${ready}` : 'Ready now'
  if (ready) return order.late ? `Was due ${ready}` : `Due ${ready}`
  const asked = clockTime(order.requested_pickup_at_utc, timeZone, nowIso)
  return asked ? `Asked for ${asked}` : 'As soon as possible'
}

export type WorkspaceLink = { label: string; description: string; to: string | null; unavailable?: string }

/** Every place the manager works from. Kitchen and pickup screens open only for people who hold that role. */
export function workspaceLinks(id: number, access: { kitchen: boolean; pickup: boolean }): WorkspaceLink[] {
  const staff = `/manage/branches/${id}/staff`
  return [
    { label: 'Orders', description: 'Accept, reject and follow every order.', to: `/manage/branches/${id}/orders` },
    access.kitchen
      ? { label: 'Kitchen', description: 'The kitchen queue, item by item.', to: `/kitchen/branches/${id}/orders` }
      : { label: 'Kitchen', description: 'The kitchen queue, item by item.', to: null, unavailable: 'Open to kitchen staff. Add a cook on Staff.' },
    access.pickup
      ? { label: 'Pickup counter', description: 'Check pickup codes and hand orders over.', to: `/pickup/branches/${id}` }
      : { label: 'Pickup counter', description: 'Check pickup codes and hand orders over.', to: null, unavailable: 'Open to pickup staff. Add someone on Staff.' },
    { label: 'Menu', description: 'Dishes, prices, options and stations.', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', description: 'Who works here and in which role.', to: staff },
    { label: 'Hours and pickup', description: 'Opening hours, slot sizes and preparation time.', to: `/manage/branches/${id}` },
    { label: 'Reports', description: 'Orders, payments and popular dishes by date.', to: `/manage/branches/${id}/reports` },
  ]
}

export function openLabel(branch: BranchOverview['branch']): { text: string; tone: 'success' | 'neutral' | 'danger' } {
  if (branch.status !== 'active') return { text: 'Suspended', tone: 'danger' }
  if (!branch.accepts_orders) return { text: 'Not taking orders', tone: 'danger' }
  if (branch.open_now === true) return { text: 'Open now', tone: 'success' }
  if (branch.open_now === false) return { text: 'Closed now', tone: 'neutral' }
  return { text: 'Hours not set', tone: 'neutral' }
}
