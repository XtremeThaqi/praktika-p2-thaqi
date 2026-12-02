import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Feedback } from '../components/ManagementUI'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterBar } from '../components/ui/FilterBar'
import { PageHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { orderStatusAccent, orderStatusTone } from '../lib/status-tone'
import { ApiError, staffBranchContext, type StaffBranchContext } from '../lib/api'
import { errorMessage, ui } from '../lib/management-ui'
import { orderManagement, type ManagedOrder, type ManagedOrderItem } from '../lib/order-management'
import { subscribeToKitchenOrders, subscribeToRealtimeState } from '../lib/realtime'
import { createCoalescedRunner, didReconnect, type ConnectionState } from '../lib/realtime-state'
import { canMarkReady, formatInZone, nextPreparationAction, preparationLabel, readyCountdown, serverClockOffset, statusLabel } from '../lib/order-workflow'
import { euro } from '../lib/public-menu'

type KitchenFilter = 'active' | 'accepted' | 'preparing' | 'ready'

export function KitchenOrdersPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<StaffBranchContext | null>(null)
  const [orders, setOrders] = useState<ManagedOrder[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [filter, setFilter] = useState<KitchenFilter>('active')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [viewerStationId, setViewerStationId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyOrder, setBusyOrder] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  const requestId = useRef(0)
  const previousConnection = useRef<ConnectionState | null>(null)
  const membership = user?.memberships.find((entry) => entry.branch_id === id && entry.role === 'kitchen')
  const canPrepare = Boolean(user && (user.is_platform_admin || membership))
  const stationName = viewerStationId === null ? 'All stations' : membership?.station_name ?? `Station #${viewerStationId}`

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1 || !canPrepare) return
    const request = ++requestId.current
    setLoading(true)
    try {
      const statuses = filter === 'active' ? undefined : [filter]
      const response = await orderManagement.kitchenOrders(id, statuses, page)
      const branchResponse = branch ? null : await staffBranchContext(id)
      if (request !== requestId.current) return
      setOrders(response.data)
      setCounts(response.meta.counts)
      setLastPage(response.meta.last_page)
      setViewerStationId(response.meta.viewer_station_id ?? null)
      setClockOffset(serverClockOffset(response.meta.server_time_utc, Date.now()))
      if (branchResponse) setBranch(branchResponse)
      setError('')
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [branch, canPrepare, filter, id, page])

  useEffect(() => {
    if (!canPrepare) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [canPrepare, load])

  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  }, [load])

  useEffect(() => {
    if (!canPrepare) return
    const refreshGate = createCoalescedRunner()
    const unsubscribeOrders = subscribeToKitchenOrders(id, membership?.station_id ?? null, () => { refreshGate.request(() => loadRef.current()) })
    const unsubscribeState = subscribeToRealtimeState((state) => {
      setConnection(state)
      const reconnected = didReconnect(previousConnection.current, state)
      previousConnection.current = state
      if (reconnected) refreshGate.request(() => loadRef.current())
    })
    return () => {
      unsubscribeOrders()
      unsubscribeState()
      refreshGate.dispose()
    }
  }, [canPrepare, id, membership?.station_id])

  async function mutate(order: ManagedOrder, operation: () => Promise<unknown>, message: string) {
    if (busyOrder !== null) return
    setBusyOrder(order.id)
    setError('')
    setSuccess('')
    try {
      await operation()
      setSuccess(message)
      await load()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        await load()
        setError(`${cause.message} The queue was refreshed with the latest saved state.`)
      } else {
        setError(errorMessage(cause))
      }
    } finally {
      setBusyOrder(null)
    }
  }

  function updateItem(order: ManagedOrder, item: ManagedOrderItem) {
    const next = nextPreparationAction(item.preparation_status)
    if (!next) return
    void mutate(order, () => orderManagement.updateItem(id, order.id, item.id, next), `${item.product_name_snapshot} marked ${next === 'in_progress' ? 'in progress' : 'completed'}.`)
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Kitchen workspace" title="Invalid branch address" description="Choose a branch from your account to open its kitchen queue." /></main>
  }
  if (!canPrepare) {
    return <main className="sofra-container flex-1 py-14"><EmptyState eyebrow="Restricted workspace" title="You do not have kitchen access to this branch." description="Ask the restaurant administrator to grant kitchen access, or return to your account to choose another branch." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const serverNow = now + clockOffset
  const navItems = [
    { label: 'Kitchen', to: `/kitchen/branches/${id}/orders`, active: true },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Kitchen workspace" trailing={<><span className="hidden text-xs text-sofra-muted sm:inline">{stationName}</span><ConnectionStatus state={connection} /></>} />

    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Sofra kitchen'}
        title={branch ? `Kitchen · ${branch.name}` : 'Kitchen queue'}
        description="Work through accepted orders, complete each station item, confirm packaging and only then mark the order ready. The countdown is calculated locally from the saved UTC deadline and never changes status by itself. This queue reloads from the API when a relevant live event arrives."
        meta={<><span className="tabular-nums">{orders.length} {orders.length === 1 ? 'order' : 'orders'} in view</span><span aria-hidden="true">·</span><span>{stationName}</span><span aria-hidden="true">·</span><span>Page {page} of {Math.max(lastPage, 1)}</span></>}
        actions={<button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh queue'}</button>}
      />
    </div>

    <div className="mt-5 space-y-2"><Feedback error={error} success={success} /></div>

    <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
      <FilterBar
        label="Kitchen status filter"
        value={filter}
        onChange={(value) => { setFilter(value as KitchenFilter); setPage(1) }}
        options={[
          { value: 'active', label: 'Active orders' },
          ...(['accepted', 'preparing', 'ready'] as const).map((status) => ({ value: status, label: statusLabel(status), count: counts[status] ?? 0 })),
        ]}
      />
      <p className="text-xs text-sofra-muted">Sorted by the branch’s saved kitchen queue.</p>
    </div>

    {loading && orders.length === 0
      ? <p role="status" className="mt-10 text-sm text-sofra-muted">Loading kitchen orders…</p>
      : orders.length === 0
        ? <EmptyState className="mt-8" title="No orders in this view" description="Accepted orders appear here. Live events reload this queue from the API; the manual refresh remains available." action={<button className={ui.secondary} onClick={() => void load()}>Refresh queue</button>} />
        : <ul className="mt-6 grid gap-4 xl:grid-cols-2">
          {orders.map((order) => {
            const countdown = readyCountdown(order.estimated_ready_at_utc, serverNow)
            const ready = canMarkReady(order.preparation)
            const busy = busyOrder === order.id
            return <li key={order.id} className={`${ui.card} border-l-2 ${orderStatusAccent(order.status)}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-2xl leading-tight text-sofra-teal">Order #{order.id}</h2>
                    <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
                  </div>
                  <p className="mt-1.5 text-sm text-sofra-muted">{order.customer?.name ?? 'Customer'} · {order.pickup_mode === 'asap' ? 'As soon as possible' : 'Scheduled pickup'}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-sm font-semibold tabular-nums ${countdown.overdue ? 'text-sofra-error' : 'text-sofra-ink'}`}>{order.estimated_ready_at_utc ? countdown.label : 'No deadline yet'}</p>
                  <p className="mt-0.5 text-xs tabular-nums text-sofra-muted">{formatInZone(order.estimated_ready_at_utc, branch?.timezone)}</p>
                </div>
              </div>

              <dl className="mt-4 grid gap-2.5 border-y border-sofra-line py-3.5 text-sm sm:grid-cols-2">
                <div><dt className="sofra-eyebrow text-sofra-muted">Requested pickup</dt><dd className="mt-1 tabular-nums leading-5">{formatInZone(order.requested_pickup_at_utc, branch?.timezone)}</dd></div>
                <div><dt className="sofra-eyebrow text-sofra-muted">Preparation started</dt><dd className="mt-1 tabular-nums leading-5">{formatInZone(order.preparation_started_at_utc, branch?.timezone)}</dd></div>
              </dl>

              {countdown.overdue && order.status !== 'ready' && <p role="status" className="mt-3 border-l-2 border-sofra-warning bg-sofra-warning-soft px-3 py-2.5 text-sm leading-6 text-sofra-warning">{countdown.label} The order stays in {statusLabel(order.status)} until staff confirms the next step.</p>}

              <ul className="divide-y divide-sofra-line/70">
                {order.items.map((item) => {
                  const next = nextPreparationAction(item.preparation_status)
                  return <li key={item.id} className="py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-semibold">{item.quantity} × {item.product_name_snapshot}</p>
                      <span className="text-xs font-semibold uppercase tracking-[0.1em] text-sofra-muted">{preparationLabel(item.preparation_status)}</span>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-sofra-muted">{item.station_name_snapshot ?? 'No station'}{item.preparation_started_at_utc ? ` · started ${formatInZone(item.preparation_started_at_utc, branch?.timezone)}` : ''}{item.completed_by ? ` · completed by ${item.completed_by.name}` : ''}</p>
                    {item.options.length > 0 && <p className="mt-1 text-sm leading-5 text-sofra-muted">{item.options.map((option) => `${option.group_name_snapshot}: ${option.choice_name_snapshot}`).join(', ')}</p>}
                    {item.note && <p className="mt-1.5 border-l-2 border-sofra-warning pl-2.5 text-sm leading-5 text-sofra-ink">Kitchen note: {item.note}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <span className="text-sm tabular-nums text-sofra-muted">{euro(item.line_total_cents)}</span>
                      {order.status === 'preparing' && next && <button disabled={busy} className={ui.secondary} onClick={() => updateItem(order, item)}>{next === 'in_progress' ? 'Start item' : 'Complete item'}</button>}
                    </div>
                  </li>
                })}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs leading-5 text-sofra-muted">{order.preparation.items_completed} of {order.preparation.items_total} items complete · packaging {order.preparation.packaging_confirmed ? 'confirmed' : 'not confirmed'}{order.packaging_confirmed_by ? ` by ${order.packaging_confirmed_by.name}` : ''}</p>
                <div className="flex flex-wrap gap-2">
                  {order.status === 'accepted' && <button disabled={busy || loading} className={ui.primary} onClick={() => void mutate(order, () => orderManagement.startPreparation(id, order.id), `Preparation started for order #${order.id}.`)}>Start preparation</button>}
                  {order.status === 'preparing' && !order.preparation.packaging_confirmed && <button disabled={busy || loading || !order.preparation.all_items_completed} className={ui.secondary} onClick={() => void mutate(order, () => orderManagement.confirmPackaging(id, order.id), `Packaging confirmed for order #${order.id}.`)}>Confirm packaging</button>}
                  {order.status === 'preparing' && <button disabled={busy || loading || !ready} className={ui.primary} onClick={() => void mutate(order, () => orderManagement.markReady(id, order.id), `Order #${order.id} is ready for pickup.`)}>Mark ready</button>}
                </div>
              </div>

              {order.status === 'preparing' && !ready && <p className="mt-3 text-xs leading-5 text-sofra-muted">Mark ready becomes available only after every item is completed and packaging is confirmed.</p>}
              {order.status === 'ready' && <p role="status" className="mt-3 border-l-2 border-sofra-success bg-sofra-success-soft px-3 py-2.5 text-sm leading-6 text-sofra-success">Ready for pickup. The countdown no longer changes this status.</p>}

              <details className="mt-4 border-t border-sofra-line pt-3 text-sm">
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.12em] text-sofra-muted hover:text-sofra-burgundy">Status, deadline and item history</summary>
                <ol className="mt-3 space-y-2">
                  {order.status_history.map((entry) => <li key={`status-${entry.version}`} className="border-l-2 border-sofra-line bg-sofra-sand/25 px-3 py-2"><p className="font-semibold">{entry.from_status ? `${statusLabel(entry.from_status)} → ` : ''}{statusLabel(entry.to_status)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, branch?.timezone)} · {entry.changed_by?.name ?? 'System'}{entry.reason ? ` · ${entry.reason}` : ''}</p></li>)}
                  {order.ready_time_history.map((entry, index) => <li key={`deadline-${index}`} className="border-l-2 border-sofra-warning bg-sofra-warning-soft px-3 py-2"><p className="font-semibold">Estimated time changed</p><p className="mt-0.5 text-xs leading-5 text-sofra-ink/80">{formatInZone(entry.previous_ready_at_utc, branch?.timezone)} → {formatInZone(entry.new_ready_at_utc, branch?.timezone)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, branch?.timezone)} · {entry.changed_by?.name ?? 'System'} · {entry.reason}</p></li>)}
                  {order.items.flatMap((item) => item.preparation_events.map((event, index) => <li key={`item-${item.id}-${index}`} className="border-l-2 border-sofra-line bg-sofra-sand/25 px-3 py-2"><p className="font-semibold">{item.product_name_snapshot}: {event.from_status ? `${preparationLabel(event.from_status)} → ` : ''}{preparationLabel(event.to_status)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(event.changed_at_utc, branch?.timezone)} · {event.changed_by?.name ?? 'System'}</p></li>))}
                </ol>
              </details>
            </li>
          })}
        </ul>}

    {orders.length > 0 && <div className="mt-6 flex items-center justify-between gap-3 border-t border-sofra-line pt-5 text-sm tabular-nums text-sofra-muted"><button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(lastPage, 1)}</span><button className={ui.secondary} disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>Next</button></div>}
  </main>
}
