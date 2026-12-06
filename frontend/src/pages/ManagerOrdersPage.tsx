import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { OrderDeadlineDialog } from '../components/OrderDeadlineDialog'
import { Feedback } from '../components/ManagementUI'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterBar } from '../components/ui/FilterBar'
import { PageHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { orderStatusAccent, orderStatusTone, paymentStatusTone } from '../lib/status-tone'
import { ApiError } from '../lib/api'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Branch } from '../lib/management'
import { orderManagement, type ManagedOrder } from '../lib/order-management'
import { subscribeToManagerOrders, subscribeToRealtimeState } from '../lib/realtime'
import { createCoalescedRunner, didReconnect, type ConnectionState } from '../lib/realtime-state'
import { formatInZone, localInputToUtc, ORDER_STATUSES, preparationLabel, readyCountdown, serverClockOffset, statusLabel, suggestedEstimatedReadyLocal } from '../lib/order-workflow'
import { euro } from '../lib/public-menu'

type Action = { kind: 'accept' | 'reject' | 'cancel' | 'deadline'; order: ManagedOrder }

export function ManagerOrdersPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<Branch | null>(null)
  const [orders, setOrders] = useState<ManagedOrder[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  const requestId = useRef(0)
  const previousConnection = useRef<ConnectionState | null>(null)
  const canManage = Boolean(user && (user.is_platform_admin || user.memberships.some((membership) => membership.branch_id === id && membership.role === 'manager')))

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1 || !canManage) return
    const request = ++requestId.current
    setLoading(true)
    try {
      const statuses = filter === 'all' ? undefined : [filter]
      const response = await orderManagement.managerOrders(id, statuses, page)
      const branchResponse = branch ? null : await management.branch(id)
      if (request !== requestId.current) return
      setOrders(response.data)
      setCounts(response.meta.counts)
      setLastPage(response.meta.last_page)
      setClockOffset(serverClockOffset(response.meta.server_time_utc, Date.now()))
      if (branchResponse) setBranch(branchResponse)
      setError('')
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [branch, canManage, filter, id, page])

  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  }, [load])

  useEffect(() => {
    if (!canManage) return
    const refreshGate = createCoalescedRunner()
    const unsubscribeOrders = subscribeToManagerOrders(id, () => { refreshGate.request(() => loadRef.current()) })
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
  }, [canManage, id])

  useEffect(() => {
    if (!canManage) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [canManage, load])

  async function refreshAfterConflict(cause: unknown) {
    if (!(cause instanceof ApiError) || cause.status !== 409) return
    await load()
    setSuccess('')
    setError(`${cause.message} The queue was refreshed with the latest saved state.`)
  }

  async function accept(dateTimeLocal: string) {
    if (!action || action.kind !== 'accept') return
    const estimatedReadyAt = localInputToUtc(dateTimeLocal)
    if (!estimatedReadyAt) throw new Error('Choose a valid estimated pickup-ready time.')
    try {
      await orderManagement.accept(id, action.order.id, estimatedReadyAt)
      setSuccess(`Order #${action.order.id} accepted.`)
      await load()
    } catch (cause) {
      await refreshAfterConflict(cause)
      throw cause
    }
  }

  async function changeDeadline(dateTimeLocal: string, reason?: string) {
    if (!action || action.kind !== 'deadline') return
    const estimatedReadyAt = localInputToUtc(dateTimeLocal)
    if (!estimatedReadyAt) throw new Error('Choose a valid estimated pickup-ready time.')
    try {
      await orderManagement.updateEstimatedReady(id, action.order.id, estimatedReadyAt, reason ?? '')
      setSuccess(`Estimated ready time updated for order #${action.order.id}.`)
      await load()
    } catch (cause) {
      await refreshAfterConflict(cause)
      throw cause
    }
  }

  async function rejectOrCancel(reason?: string) {
    if (!action || !reason) return
    try {
      if (action.kind === 'reject') await orderManagement.reject(id, action.order.id, reason)
      if (action.kind === 'cancel') await orderManagement.cancel(id, action.order.id, reason)
      setSuccess(`Order #${action.order.id} ${action.kind === 'reject' ? 'rejected' : 'cancelled'}.`)
      await load()
    } catch (cause) {
      await refreshAfterConflict(cause)
      throw cause
    }
  }

  if (!Number.isInteger(id) || id < 1) return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Manager workspace" title="Invalid branch address" description="Choose a branch from your account to open its order queue." /></main>
  if (!canManage) return <main className="sofra-container flex-1 py-14"><EmptyState eyebrow="Restricted workspace" title="You do not have manager access to this branch." description="Ask the restaurant administrator to grant manager access, or return to your account to choose another branch." /></main>

  const serverNow = now + clockOffset
  const initialDeadline = action ? suggestedEstimatedReadyLocal(action.order.requested_pickup_at_utc, branch?.default_prep_minutes ?? 20, serverNow) : ''
  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview` },
    { label: 'Branch', to: `/manage/branches/${id}` },
    { label: 'Orders', to: `/manage/branches/${id}/orders`, active: true },
    { label: 'Menu', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', to: `/manage/branches/${id}/staff` },
    { label: 'Reports', to: `/manage/branches/${id}/reports` },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Branch workspace" trailing={<ConnectionStatus state={connection} />} />
    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Sofra management'}
        title={branch ? `Orders · ${branch.name}` : 'Order queue'}
        description="Accept or reject pending pickup orders, keep the estimated ready time accurate, and cancel accepted orders with a recorded reason. The queue refreshes automatically when a relevant live event arrives."
        meta={<><span className="tabular-nums">{Object.values(counts).reduce((sum, value) => sum + value, 0)} orders in view</span><span aria-hidden="true">·</span><span>Page {page} of {Math.max(lastPage, 1)}</span></>}
        actions={<button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh queue'}</button>}
      />
    </div>
    <div className="mt-5 space-y-2"><Feedback error={error} success={success} /></div>

    <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
      <FilterBar
        label="Order status filter"
        value={filter}
        onChange={(value) => { setFilter(value); setPage(1) }}
        options={[
          { value: 'all', label: 'All orders', count: Object.values(counts).reduce((sum, value) => sum + value, 0) },
          ...ORDER_STATUSES.map((status) => ({ value: status, label: statusLabel(status), count: counts[status] ?? 0 })),
        ]}
      />
      <p className="text-xs text-sofra-muted">Sorted by the branch’s saved order queue.</p>
    </div>

    {loading && orders.length === 0
      ? <p role="status" className="mt-10 text-sm text-sofra-muted">Loading the order queue…</p>
      : orders.length === 0
        ? <EmptyState className="mt-8" title="No orders in this view" description="Accepted orders appear here. Live events reload this queue from the API; the manual refresh remains available. New pending orders can always be discovered by refreshing." action={<button className={ui.secondary} onClick={() => void load()}>Refresh queue</button>} />
        : <ul className="mt-6 grid gap-4 lg:grid-cols-2">
          {orders.map((order) => {
            const countdown = readyCountdown(order.estimated_ready_at_utc, serverNow)
            return <li key={order.id} className={`${ui.card} border-l-2 ${orderStatusAccent(order.status)}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-2xl leading-tight text-sofra-teal">Order #{order.id}</h2>
                    <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
                  </div>
                  <p className="mt-1.5 text-sm text-sofra-muted">{order.customer?.name ?? 'Customer'} · {order.pickup_mode === 'asap' ? 'As soon as possible' : 'Scheduled pickup'} · {formatInZone(order.created_at, branch?.timezone)}</p>
                </div>
                <p className="shrink-0 text-sm font-semibold tabular-nums text-sofra-ink">{euro(order.total_cents)}</p>
              </div>

              <dl className="mt-4 grid gap-3 border-y border-sofra-line py-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="sofra-eyebrow text-sofra-muted">Requested pickup</dt>
                  <dd className="mt-1.5 leading-5">{formatInZone(order.requested_pickup_at_utc, branch?.timezone)}</dd>
                </div>
                <div>
                  <dt className="sofra-eyebrow text-sofra-muted">Estimated ready</dt>
                  <dd className="mt-1.5 leading-5">{formatInZone(order.estimated_ready_at_utc, branch?.timezone)}</dd>
                  <dd className={`mt-1 text-xs ${countdown.overdue ? 'font-semibold text-sofra-error' : 'text-sofra-muted'}`}>{order.estimated_ready_at_utc ? countdown.label : 'Set when accepted'}</dd>
                </div>
                <div>
                  <dt className="sofra-eyebrow text-sofra-muted">Payment</dt>
                  <dd className="mt-1.5"><StatusBadge tone={paymentStatusTone(order.payment?.status)}>{order.payment?.status ?? 'No payment record'}</StatusBadge></dd>
                </div>
              </dl>

              <ul className="divide-y divide-sofra-line/70">
                {order.items.map((item) => <li key={item.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{item.quantity} × {item.product_name_snapshot}</p><span className="text-sm tabular-nums text-sofra-muted">{euro(item.line_total_cents)}</span></div>
                  {item.options.length > 0 && <p className="mt-1 text-sm leading-5 text-sofra-muted">{item.options.map((option) => `${option.group_name_snapshot}: ${option.choice_name_snapshot}`).join(', ')}</p>}
                  {item.note && <p className="mt-1.5 border-l-2 border-sofra-warning pl-2.5 text-sm leading-5 text-sofra-ink">Kitchen note: {item.note}</p>}
                  <p className="mt-1 text-xs text-sofra-muted">{item.station_name_snapshot ?? 'No station'} · {preparationLabel(item.preparation_status)}{item.completed_by ? ` · completed by ${item.completed_by.name}` : ''}</p>
                </li>)}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-sofra-muted">{order.items.length} {order.items.length === 1 ? 'item' : 'items'} · {order.pickup_mode === 'asap' ? 'ASAP' : 'scheduled'}</p>
                <div className="flex flex-wrap gap-2">
                  {order.status === 'pending' && <><button className={ui.primary} onClick={() => { setSuccess(''); setAction({ kind: 'accept', order }) }}>Accept</button><button className={ui.danger} onClick={() => { setSuccess(''); setAction({ kind: 'reject', order }) }}>Reject</button></>}
                  {(order.status === 'accepted' || order.status === 'preparing') && <button className={ui.secondary} onClick={() => { setSuccess(''); setAction({ kind: 'deadline', order }) }}>Change estimated time</button>}
                  {(order.status === 'accepted' || order.status === 'preparing' || order.status === 'ready') && <button className={ui.danger} onClick={() => { setSuccess(''); setAction({ kind: 'cancel', order }) }}>Cancel order</button>}
                </div>
              </div>

              <details className="mt-4 border-t border-sofra-line pt-3 text-sm">
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.12em] text-sofra-muted hover:text-sofra-burgundy">Status and deadline history</summary>
                <ol className="mt-3 space-y-2">
                  {order.status_history.map((entry) => <li key={`status-${entry.version}`} className="border-l-2 border-sofra-line bg-sofra-sand/25 px-3 py-2"><p className="font-semibold">{entry.from_status ? `${statusLabel(entry.from_status)} → ` : ''}{statusLabel(entry.to_status)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, branch?.timezone)} · {entry.changed_by?.name ?? 'System'}{entry.reason ? ` · ${entry.reason}` : ''}</p></li>)}
                  {order.ready_time_history.map((entry, index) => <li key={`ready-${index}`} className="border-l-2 border-sofra-warning bg-sofra-warning-soft px-3 py-2"><p className="font-semibold">Estimated time changed</p><p className="mt-0.5 text-xs leading-5 text-sofra-ink/80">{formatInZone(entry.previous_ready_at_utc, branch?.timezone)} → {formatInZone(entry.new_ready_at_utc, branch?.timezone)}</p><p className="mt-0.5 text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, branch?.timezone)} · {entry.changed_by?.name ?? 'System'} · {entry.reason}</p></li>)}
                </ol>
              </details>
            </li>
          })}
        </ul>}

    {orders.length > 0 && <div className="mt-6 flex items-center justify-between gap-3 border-t border-sofra-line pt-5 text-sm tabular-nums text-sofra-muted"><button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(lastPage, 1)}</span><button className={ui.secondary} disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>Next</button></div>}

    {action?.kind === 'accept' && <OrderDeadlineDialog key={`accept-${action.order.id}`} title={`Accept order #${action.order.id}?`} description="Set the confirmed estimated pickup-ready time. The customer sees this deadline separately from any requested pickup slot." confirmLabel="Accept order" initialValue={initialDeadline} requiresReason={false} onConfirm={accept} onDismiss={() => setAction(null)} />}
    {action?.kind === 'deadline' && <OrderDeadlineDialog key={`deadline-${action.order.id}`} title={`Change the estimated time for order #${action.order.id}`} description="Every deadline change stores the reason, author and previous value. The order status does not change." confirmLabel="Save estimated time" initialValue={initialDeadline} requiresReason onConfirm={changeDeadline} onDismiss={() => setAction(null)} />}
    {action?.kind === 'reject' && <ManagementActionDialog key={`reject-${action.order.id}`} title={`Reject order #${action.order.id}?`} description="Rejecting a pending order records your reason and releases its scheduled pickup capacity. The order cannot be reopened." confirmLabel="Reject order" requiresReason destructive onConfirm={rejectOrCancel} onDismiss={() => setAction(null)} />}
    {action?.kind === 'cancel' && <ManagementActionDialog key={`cancel-${action.order.id}`} title={`Cancel order #${action.order.id}?`} description="Cancelling an accepted order records your reason, releases scheduled pickup capacity and closes the order permanently." confirmLabel="Cancel order" requiresReason destructive onConfirm={rejectOrCancel} onDismiss={() => setAction(null)} />}
  </main>
}
