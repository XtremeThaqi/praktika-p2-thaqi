import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Feedback } from '../components/ManagementUI'
import { ApiError, staffBranchContext, type StaffBranchContext } from '../lib/api'
import { errorMessage, ui } from '../lib/management-ui'
import { orderManagement, type ManagedOrder, type ManagedOrderItem } from '../lib/order-management'
import { subscribeToKitchenOrders, subscribeToRealtimeState } from '../lib/realtime'
import { type ConnectionState } from '../lib/realtime-state'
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
    const unsubscribeOrders = subscribeToKitchenOrders(id, membership?.station_id ?? null, () => { void loadRef.current() })
    const unsubscribeState = subscribeToRealtimeState((state) => {
      setConnection(state)
      const reconnected = previousConnection.current !== null && previousConnection.current !== 'connected' && state === 'connected'
      previousConnection.current = state
      if (reconnected) void loadRef.current()
    })
    return () => {
      unsubscribeOrders()
      unsubscribeState()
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

  if (!Number.isInteger(id) || id < 1) return <main className="mx-auto max-w-6xl px-6 py-14">Invalid branch address.</main>
  if (!canPrepare) return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14"><h1 className="text-3xl font-bold">Kitchen queue</h1><p className="mt-3 text-stone-700">You do not have kitchen access to this branch.</p></main>

  const serverNow = now + clockOffset

  return <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
      <Link to="/account" className="text-orange-800 underline">Account</Link>
      <span className="text-stone-500">{stationName}</span>
    </div>
    <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-orange-800">{branch?.restaurant.name ?? 'Sofra kitchen'}</p>
        <h1 tabIndex={-1} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Kitchen {branch ? `at ${branch.name}` : 'queue'}</h1>
        <p className="mt-2 max-w-2xl text-stone-700">Work through accepted orders, complete each station item, confirm packaging and only then mark the order ready. The countdown is calculated locally from the saved UTC deadline and never changes status by itself. This queue reloads from the API when a relevant live event arrives.</p>
      </div>
      <div className="flex flex-col items-start gap-3">
        <ConnectionStatus state={connection} />
        <button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing...' : 'Refresh queue'}</button>
      </div>
    </div>
    <div className="mt-6"><Feedback error={error} success={success} /></div>

    <nav aria-label="Kitchen status filter" className="mt-6 flex flex-wrap gap-2">
      {(['active', 'accepted', 'preparing', 'ready'] as const).map((status) => <button key={status} type="button" aria-current={filter === status ? 'page' : undefined} onClick={() => { setFilter(status); setPage(1) }} className={filter === status ? ui.primary : ui.secondary}>{status === 'active' ? 'Active orders' : statusLabel(status)}{status !== 'active' ? ` (${counts[status] ?? 0})` : ''}</button>)}
    </nav>

    {loading && orders.length === 0 ? <p role="status" className="mt-10 text-stone-600">Loading kitchen orders...</p> : orders.length === 0 ? <section className={`${ui.card} mt-8`}><h2 className="text-xl font-bold">No orders in this view</h2><p className="mt-2 text-stone-600">Accepted orders appear here. Live events reload this queue from the API; the manual refresh remains available.</p></section> : <ul className="mt-8 grid gap-5 xl:grid-cols-2">
      {orders.map((order) => {
        const countdown = readyCountdown(order.estimated_ready_at_utc, serverNow)
        const ready = canMarkReady(order.preparation)
        const busy = busyOrder === order.id
        return <li key={order.id} className={ui.card}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-xl font-bold">Order #{order.id}</h2><p className="mt-1 text-sm text-stone-600">{order.customer?.name ?? 'Customer'} · {order.pickup_mode === 'asap' ? 'ASAP' : 'Scheduled'} · {statusLabel(order.status)}</p></div>
            <div className="text-right"><p className={`font-semibold ${countdown.overdue ? 'text-red-800' : 'text-stone-800'}`}>{order.estimated_ready_at_utc ? countdown.label : 'No deadline yet'}</p><p className="text-xs text-stone-500">{formatInZone(order.estimated_ready_at_utc, branch?.timezone)}</p></div>
          </div>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p><span className="font-semibold text-stone-600">Requested pickup:</span> {formatInZone(order.requested_pickup_at_utc, branch?.timezone)}</p><p><span className="font-semibold text-stone-600">Preparation started:</span> {formatInZone(order.preparation_started_at_utc, branch?.timezone)}</p></div>
          {countdown.overdue && order.status !== 'ready' && <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{countdown.label} The order stays in {statusLabel(order.status)} until staff confirms the next step.</p>}

          <ul className="mt-4 divide-y divide-stone-200 border-y border-stone-200">
            {order.items.map((item) => {
              const next = nextPreparationAction(item.preparation_status)
              return <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{item.quantity} × {item.product_name_snapshot}</p><span className="text-sm text-stone-600">{preparationLabel(item.preparation_status)}</span></div>
                <p className="mt-1 text-xs text-stone-500">{item.station_name_snapshot ?? 'No station'}{item.preparation_started_at_utc ? ` · started ${formatInZone(item.preparation_started_at_utc, branch?.timezone)}` : ''}{item.completed_by ? ` · completed by ${item.completed_by.name}` : ''}</p>
                {item.options.length > 0 && <p className="mt-1 text-sm text-stone-600">{item.options.map((option) => `${option.group_name_snapshot}: ${option.choice_name_snapshot}`).join(', ')}</p>}
                {item.note && <p className="mt-1 text-sm text-amber-900">Note: {item.note}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-3"><span className="text-sm tabular-nums text-stone-600">{euro(item.line_total_cents)}</span>{order.status === 'preparing' && next && <button disabled={busy} className={ui.secondary} onClick={() => updateItem(order, item)}>{next === 'in_progress' ? 'Start item' : 'Complete item'}</button>}</div>
              </li>
            })}
          </ul>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-stone-600">{order.preparation.items_completed} of {order.preparation.items_total} items complete · packaging {order.preparation.packaging_confirmed ? 'confirmed' : 'not confirmed'}{order.packaging_confirmed_by ? ` by ${order.packaging_confirmed_by.name}` : ''}</p>
            <div className="flex flex-wrap gap-2">
              {order.status === 'accepted' && <button disabled={busy || loading} className={ui.primary} onClick={() => void mutate(order, () => orderManagement.startPreparation(id, order.id), `Preparation started for order #${order.id}.`)}>Start preparation</button>}
              {order.status === 'preparing' && !order.preparation.packaging_confirmed && <button disabled={busy || loading || !order.preparation.all_items_completed} className={ui.secondary} onClick={() => void mutate(order, () => orderManagement.confirmPackaging(id, order.id), `Packaging confirmed for order #${order.id}.`)}>Confirm packaging</button>}
              {order.status === 'preparing' && <button disabled={busy || loading || !ready} className={ui.primary} onClick={() => void mutate(order, () => orderManagement.markReady(id, order.id), `Order #${order.id} is ready for pickup.`)}>Mark ready</button>}
            </div>
          </div>
          {order.status === 'preparing' && !ready && <p className="mt-3 text-sm text-stone-600">Mark ready becomes available only after every item is completed and packaging is confirmed.</p>}
          {order.status === 'ready' && <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">Ready for pickup. The countdown no longer changes this status.</p>}

          <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold text-orange-800">Status, deadline and item history</summary>
            <ol className="mt-3 space-y-2">
              {order.status_history.map((entry) => <li key={`status-${entry.version}`} className="rounded-xl bg-stone-50 p-3"><p className="font-semibold">{entry.from_status ? `${statusLabel(entry.from_status)} → ` : ''}{statusLabel(entry.to_status)}</p><p className="text-stone-600">{formatInZone(entry.changed_at_utc, branch?.timezone)} · {entry.changed_by?.name ?? 'System'}{entry.reason ? ` · ${entry.reason}` : ''}</p></li>)}
              {order.ready_time_history.map((entry, index) => <li key={`deadline-${index}`} className="rounded-xl bg-amber-50 p-3"><p className="font-semibold">Estimated time changed</p><p className="text-stone-700">{formatInZone(entry.previous_ready_at_utc, branch?.timezone)} → {formatInZone(entry.new_ready_at_utc, branch?.timezone)}</p><p className="text-stone-600">{formatInZone(entry.changed_at_utc, branch?.timezone)} · {entry.changed_by?.name ?? 'System'} · {entry.reason}</p></li>)}
              {order.items.flatMap((item) => item.preparation_events.map((event, index) => <li key={`item-${item.id}-${index}`} className="rounded-xl bg-stone-50 p-3"><p className="font-semibold">{item.product_name_snapshot}: {event.from_status ? `${preparationLabel(event.from_status)} → ` : ''}{preparationLabel(event.to_status)}</p><p className="text-stone-600">{formatInZone(event.changed_at_utc, branch?.timezone)} · {event.changed_by?.name ?? 'System'}</p></li>))}
            </ol>
          </details>
        </li>
      })}
    </ul>}

    {orders.length > 0 && <div className="mt-6 flex items-center justify-between text-sm tabular-nums text-stone-600"><button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(lastPage, 1)}</span><button className={ui.secondary} disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>Next</button></div>}
  </main>
}
