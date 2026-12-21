import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { KitchenTicket } from '../components/KitchenTicket'
import { Feedback } from '../components/ManagementUI'
import { OrderDeadlineDialog } from '../components/OrderDeadlineDialog'
import { UndoToast } from '../components/UndoToast'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { ApiError, staffBranchContext, type StaffBranchContext } from '../lib/api'
import { applyPending, deferredFailureMessage, type DeferredAction } from '../lib/deferred-actions'
import { errorMessage, ui } from '../lib/management-ui'
import { orderManagement, type ManagedOrder, type ManagedOrderItem } from '../lib/order-management'
import { subscribeToKitchenOrders, subscribeToRealtimeState } from '../lib/realtime'
import { createCoalescedRunner, didReconnect, pollWhileVisible, STAFF_ORDERS_POLL_MS, type ConnectionState } from '../lib/realtime-state'
import { localInputToUtc, serverClockOffset, suggestedEstimatedReadyLocal, suggestedPrepMinutes } from '../lib/order-workflow'
import { groupKitchenOrders, KITCHEN_STAGES, withItemCompleted } from '../lib/staff-sections'
import { useDeferredActions } from '../lib/use-deferred-actions'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

export function KitchenOrdersPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<StaffBranchContext | null>(null)
  const [orders, setOrders] = useState<ManagedOrder[]>([])
  const [viewerStationId, setViewerStationId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [delayedError, setDelayedError] = useState('')
  const [success, setSuccess] = useState('')
  const [timeFor, setTimeFor] = useState<ManagedOrder | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  useDocumentTitle(pageTitle('Kitchen', branch?.name))
  const requestId = useRef(0)
  const previousConnection = useRef<ConnectionState | null>(null)
  const membership = user?.memberships.find((entry) => entry.branch_id === id && entry.role === 'kitchen')
  const canPrepare = Boolean(user && (user.is_platform_admin || membership))
  const stationName = viewerStationId === null ? 'All stations' : membership?.station_name ?? `Station #${viewerStationId}`
  // A branch with one station (or none) has nothing to tell apart.
  const manyStations = (branch?.station_count ?? 0) > 1

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000)
    return () => window.clearInterval(timer)
  }, [])

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1 || !canPrepare) return
    const request = ++requestId.current
    setLoading(true)
    try {
      const [response, branchResponse] = await Promise.all([
        orderManagement.kitchenActiveOrders(id),
        branch ? Promise.resolve(null) : staffBranchContext(id),
      ])
      if (request !== requestId.current) return
      setOrders(response.data)
      setViewerStationId(response.meta.viewer_station_id ?? null)
      setClockOffset(serverClockOffset(response.meta.server_time_utc, Date.now()))
      if (branchResponse) setBranch(branchResponse)
      setError('')
      setLoaded(true)
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [branch, canPrepare, id])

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
    const stopPolling = pollWhileVisible(() => refreshGate.request(() => loadRef.current()), STAFF_ORDERS_POLL_MS)
    return () => {
      unsubscribeOrders()
      unsubscribeState()
      stopPolling()
      refreshGate.dispose()
    }
  }, [canPrepare, id, membership?.station_id])

  // Reload before the step leaves the pending list, so the ticket never jumps back; on failure, say why.
  const settled = useCallback(async (step: DeferredAction, cause: unknown | null) => {
    if (cause) setDelayedError(deferredFailureMessage(step.verb, cause))
    await loadRef.current()
  }, [])
  const { pending, schedule, undo } = useDeferredActions(settled)

  const shown = useMemo(() => applyPending(orders, pending), [orders, pending])
  const columns = useMemo(() => groupKitchenOrders(shown), [shown])
  const waitingKeys = useMemo(() => new Set(pending.map((step) => step.key)), [pending])
  const atPickup = shown.filter((order) => order.status === 'ready').length

  function start(order: ManagedOrder) {
    setDelayedError('')
    schedule<ManagedOrder>({
      key: String(order.id),
      group: 'start',
      label: `Order #${order.id} started`,
      verb: `start order #${order.id}`,
      apply: (current) => current.status === 'accepted' ? { ...current, status: 'preparing' } : current,
      send: ({ keepalive }) => orderManagement.startPreparation(id, order.id, { keepalive }),
    })
  }

  function itemDone(order: ManagedOrder, item: ManagedOrderItem) {
    setDelayedError('')
    schedule<ManagedOrder>({
      key: String(order.id),
      group: 'item',
      label: `${item.quantity} × ${item.product_name_snapshot} done · #${order.id}`,
      verb: `finish ${item.product_name_snapshot} on order #${order.id}`,
      apply: (current) => current.status === 'preparing' ? withItemCompleted(current, item.id) : current,
      send: ({ keepalive }) => orderManagement.updateItem(id, order.id, item.id, 'completed', { keepalive }),
    })
  }

  function allDone(order: ManagedOrder, items: ManagedOrderItem[]) {
    setDelayedError('')
    schedule<ManagedOrder>({
      key: String(order.id),
      group: 'item',
      label: `All items done · #${order.id}`,
      verb: `finish the items on order #${order.id}`,
      apply: (current) => current.status === 'preparing' ? items.reduce((value, item) => withItemCompleted(value, item.id), current) : current,
      send: async ({ keepalive }) => {
        for (const item of items) await orderManagement.updateItem(id, order.id, item.id, 'completed', { keepalive })
      },
    })
  }

  function packedReady(order: ManagedOrder) {
    setDelayedError('')
    schedule<ManagedOrder>({
      key: String(order.id),
      group: 'ready',
      label: `Order #${order.id} packed & ready`,
      verb: `mark order #${order.id} packed and ready`,
      apply: (current) => current.status === 'preparing' ? { ...current, status: 'ready', preparation: { ...current.preparation, packaging_confirmed: true } } : current,
      send: ({ keepalive }) => orderManagement.packedAndReady(id, order.id, { keepalive }),
    })
  }

  async function changeReadyTime(dateTimeLocal: string, reason?: string) {
    if (!timeFor) return
    const estimatedReadyAt = localInputToUtc(dateTimeLocal)
    if (!estimatedReadyAt) throw new Error('Choose a valid ready time.')
    try {
      await orderManagement.kitchenUpdateEstimatedReady(id, timeFor.id, estimatedReadyAt, reason ?? '')
      setError('')
      setSuccess(`Ready time changed for order #${timeFor.id}. The customer sees the new time.`)
      await load()
    } catch (cause) {
      // 409: the order moved on (for example it is ready now); show the latest tickets.
      if (cause instanceof ApiError && cause.status === 409) await load()
      throw cause
    }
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

  return <main className="mx-auto w-full max-w-[110rem] flex-1 px-3 pb-36 pt-4 sm:px-6 sm:pt-8">
    <StaffNav items={navItems} label="Kitchen workspace" trailing={<>{manyStations && <span className="text-sm text-sofra-muted">{stationName}</span>}<ConnectionStatus state={connection} /></>} />

    <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-sofra-burgundy">{branch?.restaurant.name ?? 'Kitchen'}</p>
        <h1 tabIndex={-1} className="mt-1 font-display text-3xl leading-tight text-sofra-teal outline-none">{branch ? `Kitchen · ${branch.name}` : 'Kitchen'}</h1>
      </div>
      <button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh'}</button>
    </div>

    <div className="mt-3 space-y-2"><Feedback error={error} success={success} /></div>

    {/* Sticks just under the site header, which is 4.5rem tall. */}
    <nav aria-label="Stages" className="sticky top-[calc(4.5rem+1px)] z-30 -mx-3 mt-3 flex gap-1.5 border-b border-sofra-line bg-sofra-paper/95 px-3 py-2 backdrop-blur lg:hidden">
      {KITCHEN_STAGES.map((stage) => <a key={stage.id} href={`#stage-${stage.id}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-sofra-sm border border-sofra-line bg-sofra-paper px-2 text-sm font-semibold text-sofra-teal">
        {stage.title} <span className="rounded-full bg-sofra-teal px-1.5 text-xs tabular-nums text-sofra-on-teal">{columns[stage.id].length}</span>
      </a>)}
    </nav>

    {!loaded && loading
      ? <p role="status" className="mt-10 text-base text-sofra-muted">Loading orders…</p>
      : <div className="mt-4 grid gap-6 lg:grid-cols-3 lg:gap-4">
        {KITCHEN_STAGES.map((stage) => <section key={stage.id} id={`stage-${stage.id}`} aria-labelledby={`stage-${stage.id}-title`} className="scroll-mt-36 lg:rounded-sofra lg:bg-sofra-sand/30 lg:p-3">
          <h2 id={`stage-${stage.id}-title`} className="flex items-baseline gap-2 font-display text-2xl text-sofra-teal">{stage.title} <span className="font-sans text-base tabular-nums text-sofra-muted">({columns[stage.id].length})</span></h2>
          {columns[stage.id].length
            ? <ul className="mt-3 space-y-3" aria-label={`${stage.title}, earliest deadline first`}>
              {columns[stage.id].map((order) => <KitchenTicket
                key={order.id}
                order={order}
                stage={stage.id}
                timeZone={branch?.timezone}
                serverNow={serverNow}
                showStations={manyStations && viewerStationId === null}
                waiting={waitingKeys.has(String(order.id))}
                onStart={() => start(order)}
                onItemDone={(item) => itemDone(order, item)}
                onAllDone={(items) => allDone(order, items)}
                onPackedReady={() => packedReady(order)}
                onChangeTime={() => { setSuccess(''); setTimeFor(order) }}
              />)}
            </ul>
            : <p className="mt-3 text-base text-sofra-muted">{stage.empty}</p>}
        </section>)}
      </div>}

    {loaded && <p className="mt-6 text-sm text-sofra-muted"><span className="font-semibold tabular-nums text-sofra-ink">{atPickup}</span> {atPickup === 1 ? 'order is' : 'orders are'} waiting at pickup.</p>}

    {timeFor && <OrderDeadlineDialog
      key={`deadline-${timeFor.id}`}
      title={`Change the ready time for order #${timeFor.id}`}
      description="The customer sees the new time straight away. Every change keeps the reason, who made it and the previous time."
      confirmLabel="Save ready time"
      initialValue={suggestedEstimatedReadyLocal(timeFor.requested_pickup_at_utc, suggestedPrepMinutes(timeFor, branch?.default_prep_minutes), serverNow)}
      requiresReason
      onConfirm={changeReadyTime}
      onDismiss={() => setTimeFor(null)}
    />}

    <UndoToast pending={pending} onUndo={undo} error={delayedError} onDismissError={() => setDelayedError('')} />
  </main>
}
