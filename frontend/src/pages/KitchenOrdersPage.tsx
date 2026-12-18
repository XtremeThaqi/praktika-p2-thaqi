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
import { formatInZone, nextPreparationAction, preparationLabel, serverClockOffset, statusLabel } from '../lib/order-workflow'
import { byDeadline, deadlineTimer, kitchenStep, pickupLine } from '../lib/staff-display'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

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
  useDocumentTitle(pageTitle('Kitchen', branch?.name))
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
        setError(`${cause.message} The list now shows the latest orders.`)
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
    return <main className="sofra-container flex-1 py-14"><PageHeader title="Branch not found" description="Choose a branch from your account to open its kitchen." /></main>
  }
  if (!canPrepare) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" title="You don’t have kitchen access to this branch." description="Ask the restaurant manager for kitchen access, or choose another branch from your account." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const serverNow = now + clockOffset
  const navItems = [
    { label: 'Kitchen', to: `/kitchen/branches/${id}/orders`, active: true },
    { label: 'Account', to: '/account' },
  ]
  const sorted = byDeadline(orders)

  return <main className="sofra-container flex-1 py-6 sm:py-10">
    <StaffNav items={navItems} label="Kitchen workspace" trailing={<><span className="text-sm text-sofra-muted">{stationName}</span><ConnectionStatus state={connection} /></>} />

    <div className="mt-6">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Kitchen'}
        title={branch ? `Kitchen · ${branch.name}` : 'Kitchen'}
        description="Earliest deadline first. Start an order, finish each item, pack it, then mark it ready."
        actions={<button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh'}</button>}
      />
    </div>

    <div className="mt-5 space-y-2"><Feedback error={error} success={success} /></div>

    <div className="mt-5">
      <FilterBar
        label="Show orders"
        value={filter}
        onChange={(value) => { setFilter(value as KitchenFilter); setPage(1) }}
        options={[
          { value: 'active', label: 'All active' },
          ...(['accepted', 'preparing', 'ready'] as const).map((status) => ({ value: status, label: statusLabel(status), count: counts[status] ?? 0 })),
        ]}
      />
    </div>

    {loading && orders.length === 0
      ? <p role="status" className="mt-10 text-base text-sofra-muted">Loading orders…</p>
      : orders.length === 0
        ? <EmptyState className="mt-8" title="No orders here right now" description="New orders appear here as soon as they are accepted." action={<button className={ui.secondary} onClick={() => void load()}>Refresh</button>} />
        : <ul className="mt-6 grid gap-5 xl:grid-cols-2" aria-label="Orders, earliest deadline first">
          {sorted.map((order) => {
            const timer = deadlineTimer(order.estimated_ready_at_utc, serverNow)
            const step = kitchenStep(order)
            const busy = busyOrder === order.id
            const readyBy = formatInZone(order.estimated_ready_at_utc, branch?.timezone, serverNow)
            const hasHistory = order.status_history.length > 0 || order.ready_time_history.length > 0 || order.items.some((item) => item.preparation_events.length > 0)
            return <li key={order.id} className={`${ui.card} border-l-4 ${timer.late && order.status !== 'ready' ? 'border-l-sofra-error' : orderStatusAccent(order.status)}`}>
              <article aria-labelledby={`order-${order.id}-title`}>
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <h2 id={`order-${order.id}-title`} className="font-display text-4xl leading-none text-sofra-teal sm:text-5xl"><span className="sr-only">Order </span>#{order.id}</h2>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-sofra-ink">
                      <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
                      <span>{pickupLine(order.pickup_mode, order.requested_pickup_at_utc, branch?.timezone, serverNow)}</span>
                      <span className="text-sofra-muted">· {order.customer?.name ?? 'Customer'}</span>
                    </p>
                  </div>
                  {order.status !== 'ready' && <div className="shrink-0 text-left">
                    <p className={`text-2xl font-semibold leading-tight tabular-nums sm:text-3xl ${timer.late ? 'text-sofra-error' : timer.soon ? 'text-sofra-warning' : 'text-sofra-ink'}`}>{timer.label}</p>
                    {order.estimated_ready_at_utc && <p className="mt-1 text-sm tabular-nums text-sofra-muted">Ready by {readyBy}</p>}
                  </div>}
                </div>

                <ul className="mt-5 divide-y divide-sofra-line/70 border-y border-sofra-line">
                  {order.items.map((item) => {
                    const next = nextPreparationAction(item.preparation_status)
                    return <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                      <div className="min-w-0 flex-1 basis-44">
                        <p className="text-xl font-semibold leading-snug text-sofra-ink"><span className="whitespace-nowrap tabular-nums">{item.quantity} ×</span> {item.product_name_snapshot}</p>
                        {item.options.length > 0 && <p className="mt-1 text-base leading-6 text-sofra-ink/80">{item.options.map((option) => option.choice_name_snapshot).join(' · ')}</p>}
                        {item.note && <p className="mt-2 border-l-4 border-sofra-warning bg-sofra-warning-soft px-3 py-1.5 text-base leading-6 text-sofra-ink">Note: {item.note}</p>}
                        {item.station_name_snapshot && viewerStationId === null && <p className="mt-1 text-sm text-sofra-muted">{item.station_name_snapshot}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className={`text-sm font-semibold ${item.preparation_status === 'completed' ? 'text-sofra-success' : 'text-sofra-muted'}`}>{item.preparation_status === 'completed' ? '✓ Done' : preparationLabel(item.preparation_status)}</span>
                        {order.status === 'preparing' && next && <button disabled={busy} className={ui.secondary} onClick={() => updateItem(order, item)}>{next === 'in_progress' ? 'Start' : 'Done'}<span className="sr-only"> {item.product_name_snapshot}</span></button>}
                      </div>
                    </li>
                  })}
                </ul>

                <div className="mt-5">
                  {step === 'start' && <button disabled={busy || loading} className={`${ui.primary} min-h-14 w-full text-base`} onClick={() => void mutate(order, () => orderManagement.startPreparation(id, order.id), `Order #${order.id} started.`)}>Start preparing</button>}
                  {step === 'items' && <p className="text-base text-sofra-muted"><span className="font-semibold text-sofra-ink tabular-nums">{order.preparation.items_completed} of {order.preparation.items_total}</span> items done. Mark each item done to pack the order.</p>}
                  {step === 'packaging' && <button disabled={busy || loading} className={`${ui.primary} min-h-14 w-full text-base`} onClick={() => void mutate(order, () => orderManagement.confirmPackaging(id, order.id), `Order #${order.id} packed.`)}>Confirm packaging</button>}
                  {step === 'ready' && <button disabled={busy || loading} className={`${ui.primary} min-h-14 w-full text-base`} onClick={() => void mutate(order, () => orderManagement.markReady(id, order.id), `Order #${order.id} is ready for pickup.`)}>Mark ready</button>}
                  {step === 'done' && <p role="status" className="border-l-4 border-sofra-success bg-sofra-success-soft px-3 py-2.5 text-base font-semibold text-sofra-success">Ready for pickup{readyBy !== 'Not set' ? ` · ${readyBy}` : ''}</p>}
                </div>

                {hasHistory && <details className="mt-4 text-sm">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-sofra-muted hover:text-sofra-burgundy">History</summary>
                  <p className="mt-1 text-sm text-sofra-muted">{order.preparation_started_at_utc ? `Started ${formatInZone(order.preparation_started_at_utc, branch?.timezone, serverNow)}` : 'Not started yet'}{order.packaging_confirmed_by ? ` · packed by ${order.packaging_confirmed_by.name}` : ''}</p>
                  <ol className="mt-3 space-y-2">
                    {order.status_history.map((entry) => <li key={`status-${entry.version}`} className="border-l-2 border-sofra-line bg-sofra-sand/25 px-3 py-2"><p className="font-semibold">{entry.from_status ? `${statusLabel(entry.from_status)} → ` : ''}{statusLabel(entry.to_status)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, branch?.timezone, serverNow)} · {entry.changed_by?.name ?? 'System'}{entry.reason ? ` · ${entry.reason}` : ''}</p></li>)}
                    {order.ready_time_history.map((entry, index) => <li key={`deadline-${index}`} className="border-l-2 border-sofra-warning bg-sofra-warning-soft px-3 py-2"><p className="font-semibold">Ready time changed</p><p className="mt-0.5 text-xs leading-5 text-sofra-ink/80">{formatInZone(entry.previous_ready_at_utc, branch?.timezone, serverNow)} → {formatInZone(entry.new_ready_at_utc, branch?.timezone, serverNow)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, branch?.timezone, serverNow)} · {entry.changed_by?.name ?? 'System'} · {entry.reason}</p></li>)}
                    {order.items.flatMap((item) => item.preparation_events.map((event, index) => <li key={`item-${item.id}-${index}`} className="border-l-2 border-sofra-line bg-sofra-sand/25 px-3 py-2"><p className="font-semibold">{item.product_name_snapshot}: {event.from_status ? `${preparationLabel(event.from_status)} → ` : ''}{preparationLabel(event.to_status)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(event.changed_at_utc, branch?.timezone, serverNow)} · {event.changed_by?.name ?? 'System'}</p></li>))}
                  </ol>
                </details>}
              </article>
            </li>
          })}
        </ul>}

    {lastPage > 1 && <div className="mt-6 flex items-center justify-between gap-3 border-t border-sofra-line pt-5 text-sm tabular-nums text-sofra-muted"><button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {lastPage}</span><button className={ui.secondary} disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>Next</button></div>}
  </main>
}
