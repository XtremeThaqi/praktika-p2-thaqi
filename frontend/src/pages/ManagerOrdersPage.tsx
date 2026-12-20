import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { ManagerOrderCard } from '../components/ManagerOrderCard'
import { OrderDeadlineDialog } from '../components/OrderDeadlineDialog'
import { Feedback } from '../components/ManagementUI'
import { UndoToast } from '../components/UndoToast'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { ApiError } from '../lib/api'
import { applyPending, deferredFailureMessage, type DeferredAction } from '../lib/deferred-actions'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Branch } from '../lib/management'
import { createChime, savedSoundPreference, saveSoundPreference } from '../lib/new-order-alert'
import { orderManagement, type ManagedOrder } from '../lib/order-management'
import { subscribeToManagerOrders, subscribeToRealtimeState } from '../lib/realtime'
import { createCoalescedRunner, didReconnect, pollWhileVisible, STAFF_ORDERS_POLL_MS, type ConnectionState } from '../lib/realtime-state'
import { formatInZone, localInputToUtc, serverClockOffset, suggestedEstimatedReadyLocal, suggestedPrepMinutes } from '../lib/order-workflow'
import { groupManagerOrders, MANAGER_SECTIONS, newArrivals, waitingTooLong, type ManagerSection } from '../lib/staff-sections'
import { useDeferredActions } from '../lib/use-deferred-actions'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

type Action = { kind: 'accept' | 'reject' | 'cancel' | 'deadline'; order: ManagedOrder }

const ARRIVAL_HIGHLIGHT_MS = 6_000
const sectionEmpty: Record<ManagerSection, string> = {
  new: 'No new orders. They appear here the moment a customer orders.',
  progress: 'Nothing being prepared right now.',
  ready: 'Nothing waiting at the counter.',
  finished: 'Nothing finished yet today.',
}

export function ManagerOrdersPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<Branch | null>(null)
  const [active, setActive] = useState<ManagedOrder[]>([])
  const [finished, setFinished] = useState<ManagedOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [delayedError, setDelayedError] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set())
  const [finishedOpen, setFinishedOpen] = useState(false)
  const [arrived, setArrived] = useState<ReadonlySet<number>>(() => new Set())
  const [soundOn, setSoundOn] = useState(savedSoundPreference)
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  useDocumentTitle(pageTitle('Orders', branch?.name))
  const requestId = useRef(0)
  const previousConnection = useRef<ConnectionState | null>(null)
  const knownPending = useRef<Set<number> | null>(null)
  const chimedOverdue = useRef(new Set<number>())
  const soundRef = useRef(soundOn)
  const chime = useRef<ReturnType<typeof createChime> | null>(null)
  const canManage = Boolean(user && (user.is_platform_admin || user.memberships.some((membership) => membership.branch_id === id && membership.role === 'manager')))

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000)
    return () => window.clearInterval(timer)
  }, [])

  // Sound: browsers allow it only after a click on the page. A saved "on" waits for the first one.
  useEffect(() => {
    chime.current = createChime()
    const unlock = () => { if (soundRef.current) chime.current?.unlock() }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      chime.current?.close()
      chime.current = null
    }
  }, [])

  function toggleSound() {
    const next = !soundOn
    soundRef.current = next
    setSoundOn(next)
    saveSoundPreference(next)
    if (next) {
      chime.current?.unlock()
      chime.current?.play()
    }
  }

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1 || !canManage) return
    const request = ++requestId.current
    setLoading(true)
    try {
      const [open, done, branchResponse] = await Promise.all([
        orderManagement.managerActiveOrders(id),
        orderManagement.managerFinishedToday(id),
        branch ? Promise.resolve(null) : management.branch(id),
      ])
      if (request !== requestId.current) return
      const fresh = newArrivals(knownPending.current, open.data)
      knownPending.current = new Set([...(knownPending.current ?? []), ...open.data.filter((order) => order.status === 'pending').map((order) => order.id)])
      setActive(open.data)
      setFinished(done.data)
      setClockOffset(serverClockOffset(open.meta.server_time_utc, Date.now()))
      if (branchResponse) setBranch(branchResponse)
      setError('')
      setLoaded(true)
      if (fresh.length) {
        setArrived((current) => new Set([...current, ...fresh]))
        window.setTimeout(() => setArrived((current) => new Set([...current].filter((orderId) => !fresh.includes(orderId)))), ARRIVAL_HIGHLIGHT_MS)
        if (soundRef.current) chime.current?.play()
      }
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [branch, canManage, id])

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
    // A fallback in case a live event is missed: re-check now and then.
    const stopPolling = pollWhileVisible(() => refreshGate.request(() => loadRef.current()), STAFF_ORDERS_POLL_MS)
    return () => {
      unsubscribeOrders()
      unsubscribeState()
      stopPolling()
      refreshGate.dispose()
    }
  }, [canManage, id])

  useEffect(() => {
    if (!canManage) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [canManage, load])

  // A delayed step has been answered: reload first, so the order never flickers back; on failure say why.
  const settled = useCallback(async (step: DeferredAction, cause: unknown | null) => {
    if (cause) {
      setSuccess('')
      setDelayedError(deferredFailureMessage(step.verb, cause))
    }
    await loadRef.current()
  }, [])
  const { pending, schedule, undo } = useDeferredActions(settled)

  const serverNow = now + clockOffset
  const orders = useMemo(() => applyPending([...active, ...finished], pending), [active, finished, pending])
  const groups = useMemo(() => groupManagerOrders(orders), [orders])
  const busyKeys = useMemo(() => new Set(pending.map((step) => step.key)), [pending])

  // A new order still waiting after three minutes chimes once more.
  useEffect(() => {
    const overdue = groups.new.filter((order) => waitingTooLong(order, serverNow) && !chimedOverdue.current.has(order.id))
    if (!overdue.length) return
    for (const order of overdue) chimedOverdue.current.add(order.id)
    if (soundRef.current) chime.current?.play()
  }, [groups.new, serverNow])

  function suggestedReady(order: ManagedOrder): string | null {
    return localInputToUtc(suggestedEstimatedReadyLocal(order.requested_pickup_at_utc, suggestedPrepMinutes(order, branch?.default_prep_minutes), serverNow))
  }

  function acceptNow(order: ManagedOrder) {
    const readyAt = suggestedReady(order)
    if (!readyAt) return
    setError('')
    setSuccess('')
    setDelayedError('')
    schedule<ManagedOrder>({
      key: String(order.id),
      group: 'decision',
      label: `Order #${order.id} accepted · ready ${formatInZone(readyAt, branch?.timezone, serverNow)}`,
      verb: `accept order #${order.id}`,
      apply: (current) => current.status === 'pending' ? { ...current, status: 'accepted', estimated_ready_at_utc: readyAt } : current,
      send: ({ keepalive }) => orderManagement.accept(id, order.id, readyAt, { keepalive }),
    })
  }

  async function refreshAfterConflict(cause: unknown) {
    if (!(cause instanceof ApiError) || cause.status !== 409) return
    await load()
    setSuccess('')
    setError(`${cause.message} The list now shows the latest orders.`)
  }

  async function acceptAt(dateTimeLocal: string) {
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

  function open(kind: Action['kind'], order: ManagedOrder) {
    setSuccess('')
    setAction({ kind, order })
  }

  function toggle(orderId: number) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(orderId)) next.delete(orderId)
      else next.add(orderId)
      return next
    })
  }

  if (!Number.isInteger(id) || id < 1) return <main className="sofra-container flex-1 py-14"><PageHeader title="Branch not found" description="Choose a branch from your account to open its orders." /></main>
  if (!canManage) return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" title="You don’t have manager access to this branch." description="Ask the restaurant administrator for manager access, or choose another branch from your account." /></main>

  const initialDeadline = action ? suggestedEstimatedReadyLocal(action.order.requested_pickup_at_utc, suggestedPrepMinutes(action.order, branch?.default_prep_minutes), serverNow) : ''
  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview` },
    { label: 'Branch', to: `/manage/branches/${id}` },
    { label: 'Orders', to: `/manage/branches/${id}/orders`, active: true },
    { label: 'Menu', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', to: `/manage/branches/${id}/staff` },
    { label: 'Reports', to: `/manage/branches/${id}/reports` },
    { label: 'Account', to: '/account' },
  ]

  const card = (order: ManagedOrder, section: ManagerSection) => {
    const readyAt = section === 'new' ? suggestedReady(order) : null
    return <ManagerOrderCard
      key={order.id}
      order={order}
      section={section}
      timeZone={branch?.timezone}
      serverNow={serverNow}
      expanded={expanded.has(order.id)}
      onToggle={() => toggle(order.id)}
      arrived={arrived.has(order.id)}
      overdue={section === 'new' && waitingTooLong(order, serverNow)}
      busy={busyKeys.has(String(order.id))}
      suggestedReadyLabel={readyAt ? formatInZone(readyAt, branch?.timezone, serverNow) : ''}
      onAccept={() => acceptNow(order)}
      onOtherTime={() => open('accept', order)}
      onReject={() => open('reject', order)}
      onCancel={() => open('cancel', order)}
      onChangeTime={() => open('deadline', order)}
    />
  }

  return <main className="sofra-container flex-1 pb-36 pt-6 sm:pt-10">
    <StaffNav items={navItems} label="Branch workspace" trailing={<ConnectionStatus state={connection} />} />
    <div className="mt-6">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Orders'}
        title={branch ? `Orders · ${branch.name}` : 'Orders'}
        description="New orders at the top. Accept in one tap; every step can be undone for a few seconds."
        actions={<>
          <button type="button" aria-pressed={soundOn} className={ui.secondary} onClick={toggleSound}>
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8v4h3l4 3V5L7 8H4z" />{soundOn ? <path d="M14 7.5a3.5 3.5 0 0 1 0 5M16 5.5a6.5 6.5 0 0 1 0 9" /> : <path d="m14 8 4 4m0-4-4 4" />}</svg>
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
          <button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        </>}
      />
    </div>
    <div className="mt-4 space-y-2"><Feedback error={error} success={success} /></div>

    {!loaded && loading
      ? <p role="status" className="mt-10 text-sm text-sofra-muted">Loading orders…</p>
      : <div className="mt-6 space-y-8">
        {MANAGER_SECTIONS.map(({ id: section, title }) => {
          const list = groups[section]
          const headingId = `section-${section}`
          if (section === 'finished') {
            return <section key={section} aria-labelledby={headingId} className="border-t border-sofra-line pt-5">
              <h2 id={headingId} className="font-display text-xl text-sofra-teal">
                <button type="button" aria-expanded={finishedOpen} aria-controls="finished-orders" className="inline-flex min-h-11 items-center gap-2 hover:text-sofra-burgundy" onClick={() => setFinishedOpen(!finishedOpen)}>
                  <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 transition-transform duration-200 ${finishedOpen ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
                  {title} <span className="font-sans text-base tabular-nums text-sofra-muted">({list.length})</span>
                </button>
              </h2>
              <div id="finished-orders" hidden={!finishedOpen}>
                {finishedOpen && (list.length
                  ? <ul className="mt-3 grid gap-2.5 xl:grid-cols-2">{list.map((order) => card(order, section))}</ul>
                  : <p className="mt-2 text-sm text-sofra-muted">{sectionEmpty[section]}</p>)}
              </div>
            </section>
          }
          return <section key={section} aria-labelledby={headingId}>
            <div className="flex items-baseline justify-between gap-3 border-b border-sofra-line pb-2">
              <h2 id={headingId} className="font-display text-xl text-sofra-teal sm:text-2xl">{title} <span className="font-sans text-base tabular-nums text-sofra-muted">({list.length})</span></h2>
            </div>
            {list.length
              ? <ul className="mt-3 grid gap-2.5 xl:grid-cols-2">{list.map((order) => card(order, section))}</ul>
              : <p className="mt-3 text-sm text-sofra-muted">{sectionEmpty[section]}</p>}
          </section>
        })}
      </div>}

    <UndoToast pending={pending} onUndo={undo} error={delayedError} onDismissError={() => setDelayedError('')} />

    {action?.kind === 'accept' && <OrderDeadlineDialog key={`accept-${action.order.id}`} title={`Accept order #${action.order.id}?`} description="Choose when it will be ready. The customer sees this time." confirmLabel="Accept order" initialValue={initialDeadline} requiresReason={false} onConfirm={acceptAt} onDismiss={() => setAction(null)} />}
    {action?.kind === 'deadline' && <OrderDeadlineDialog key={`deadline-${action.order.id}`} title={`Change the ready time for order #${action.order.id}`} description="Every change keeps the reason, who made it and the previous time. The order status does not change." confirmLabel="Save ready time" initialValue={initialDeadline} requiresReason onConfirm={changeDeadline} onDismiss={() => setAction(null)} />}
    {action?.kind === 'reject' && <ManagementActionDialog key={`reject-${action.order.id}`} title={`Reject order #${action.order.id}?`} description="The customer is told, with your reason. A rejected order cannot be reopened." confirmLabel="Reject order" requiresReason destructive onConfirm={rejectOrCancel} onDismiss={() => setAction(null)} />}
    {action?.kind === 'cancel' && <ManagementActionDialog key={`cancel-${action.order.id}`} title={`Cancel order #${action.order.id}?`} description="The customer is told, with your reason. The order closes for good." confirmLabel="Cancel order" requiresReason destructive onConfirm={rejectOrCancel} onDismiss={() => setAction(null)} />}
  </main>
}
