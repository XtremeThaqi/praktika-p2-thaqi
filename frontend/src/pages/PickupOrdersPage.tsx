import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Feedback } from '../components/ManagementUI'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { orderStatusTone, paymentStatusTone } from '../lib/status-tone'
import { ApiError, staffBranchContext, type StaffBranchContext } from '../lib/api'
import { errorMessage, ui } from '../lib/management-ui'
import { formatInZone, readyCountdown, serverClockOffset, statusLabel } from '../lib/order-workflow'
import {
  canConfirmPickupHandover,
  canRecordPickupPayment,
  formatPickupCode,
  isCompletePickupCode,
  normalizePickupCode,
  pickupStation,
  type PickupOrder,
} from '../lib/pickup'
import { subscribeToManagerOrders, subscribeToRealtimeState } from '../lib/realtime'
import { createCoalescedRunner, didReconnect, type ConnectionState } from '../lib/realtime-state'
import { euro } from '../lib/public-menu'

export function PickupOrdersPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<StaffBranchContext | null>(null)
  const [orders, setOrders] = useState<PickupOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [codeError, setCodeError] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verified, setVerified] = useState<PickupOrder | null>(null)
  const [verifiedCode, setVerifiedCode] = useState('')
  const [busyOrder, setBusyOrder] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  const requestId = useRef(0)
  const codeRef = useRef<HTMLInputElement>(null)
  const previousConnection = useRef<ConnectionState | null>(null)
  const membership = user?.memberships.find((entry) => entry.branch_id === id && entry.role === 'pickup')
  const canHandle = Boolean(user && (user.is_platform_admin || membership))

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1 || !canHandle) return
    const request = ++requestId.current
    setLoading(true)
    try {
      const [queue, context] = await Promise.all([
        pickupStation.queue(id),
        branch ? Promise.resolve(null) : staffBranchContext(id),
      ])
      if (request !== requestId.current) return
      setOrders(queue)
      if (queue[0]?.server_time_utc) setClockOffset(serverClockOffset(queue[0].server_time_utc, Date.now()))
      if (context) setBranch(context)
      setError('')
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [branch, canHandle, id])

  useEffect(() => {
    if (!canHandle) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [canHandle, load])

  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  }, [load])

  useEffect(() => {
    if (!canHandle) return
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
  }, [canHandle, id])

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (verifying) return
    const normalized = normalizePickupCode(codeInput)
    if (!isCompletePickupCode(normalized)) {
      setCodeError('Enter the full 24-character pickup code shown under the customer QR.')
      setVerified(null)
      setVerifiedCode('')
      return
    }

    setVerifying(true)
    setCodeError('')
    setError('')
    setSuccess('')
    try {
      const order = await pickupStation.verify(id, normalized)
      setVerified(order)
      setVerifiedCode(normalized)
      setSuccess(`Pickup code verified for order #${order.id}. Verifying does not complete the order.`)
    } catch (cause) {
      setVerified(null)
      setVerifiedCode('')
      if (cause instanceof ApiError && (cause.status === 404 || cause.status === 409)) {
        setCodeError(cause.message)
      } else {
        setError(errorMessage(cause))
      }
    } finally {
      setVerifying(false)
    }
  }

  async function recordPayment(order: PickupOrder) {
    if (busyOrder !== null) return
    setBusyOrder(order.id)
    setError('')
    setSuccess('')
    try {
      const updated = await pickupStation.recordPayment(id, order.id)
      setVerified(updated)
      setSuccess(`Payment recorded for order #${order.id}. Confirm the handover when the customer receives the order.`)
      await load()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load()
      setError(errorMessage(cause))
    } finally {
      setBusyOrder(null)
    }
  }

  async function confirmHandover(order: PickupOrder) {
    if (busyOrder !== null || !verifiedCode) return
    setBusyOrder(order.id)
    setError('')
    setSuccess('')
    try {
      const updated = await pickupStation.handover(id, order.id, verifiedCode)
      setVerified(updated)
      setVerifiedCode('')
      setCodeInput('')
      setSuccess(`Order #${order.id} was handed over and completed. This pickup code cannot be reused.`)
      await load()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load()
      setError(errorMessage(cause))
    } finally {
      setBusyOrder(null)
    }
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Pickup workspace" title="Invalid branch address" description="Choose a branch from your account to open its pickup station." /></main>
  }
  if (!canHandle) {
    return <main className="sofra-container flex-1 py-14"><EmptyState eyebrow="Restricted workspace" title="You do not have pickup access to this branch." description="Ask the restaurant administrator to grant pickup access, or return to your account to choose another branch." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const serverNow = now + clockOffset
  const verifiedBusy = verified ? busyOrder === verified.id : false
  const navItems = [
    { label: 'Pickup', to: `/pickup/branches/${id}`, active: true },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Pickup workspace" trailing={<ConnectionStatus state={connection} />} />

    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Sofra pickup'}
        title={branch ? `Pickup · ${branch.name}` : 'Pickup station'}
        description="Verify the customer’s QR or manual code, record payment at pickup, then confirm the handover. Scanning or verifying never completes an order by itself."
        meta={<><span className="tabular-nums">{orders.length} ready {orders.length === 1 ? 'order' : 'orders'}</span><span aria-hidden="true">·</span><span>Payment before handover</span></>}
        actions={<button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh queue'}</button>}
      />
    </div>

    <div className="mt-5 space-y-2"><Feedback error={error} success={success} /></div>

    <section className={`${ui.card} mt-6`} aria-labelledby="verify-heading">
      <SectionHeader id="verify-heading" title="Verify a pickup code" description="Enter the code shown under the customer QR. Verification only checks the order — it does not complete the handover." />
      <form className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end" noValidate onSubmit={(event) => void verifyCode(event)}>
        <div>
          <label htmlFor="pickup-code" className="block text-sm font-semibold text-sofra-ink">Pickup code</label>
          <input
            id="pickup-code"
            ref={codeRef}
            value={codeInput}
            onChange={(event) => { setCodeInput(event.target.value); setCodeError('') }}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            placeholder="0000 0000 0000 0000 0000 0000"
            aria-invalid={Boolean(codeError)}
            aria-describedby={codeError ? 'pickup-code-error pickup-code-hint' : 'pickup-code-hint'}
            className={`${ui.input} font-mono tracking-wider`}
          />
          <p id="pickup-code-hint" className="mt-1.5 text-xs leading-5 text-sofra-muted">24 characters. Spaces, dashes and lowercase letters are accepted. The server checks the code against this branch.</p>
          {codeError && <p id="pickup-code-error" role="alert" className="mt-2 border-l-2 border-sofra-error bg-sofra-error-soft px-3 py-2 text-sm leading-6 text-sofra-error">{codeError}</p>}
        </div>
        <button type="submit" className={ui.primary} disabled={verifying}>{verifying ? 'Verifying…' : 'Verify code'}</button>
      </form>
    </section>

    {verified && <section className={`${ui.card} mt-6 border-sofra-teal/40`} aria-labelledby="verified-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="verified-heading" className="font-display text-2xl leading-tight text-sofra-teal">Order #{verified.id}</h2>
            <StatusBadge tone={orderStatusTone(verified.status)}>{statusLabel(verified.status)}</StatusBadge>
            <StatusBadge tone={paymentStatusTone(verified.payment?.status)}>{verified.payment?.status === 'paid' ? 'Paid' : verified.payment ? 'Unpaid' : 'No payment record'}</StatusBadge>
          </div>
          <p className="mt-1.5 text-sm text-sofra-muted">{verified.customer?.name ?? 'Customer'} · {verified.pickup_mode === 'asap' ? 'As soon as possible' : 'Scheduled pickup'}</p>
        </div>
        <p className="shrink-0 text-lg font-semibold tabular-nums text-sofra-ink">{euro(verified.total_cents)}</p>
      </div>

      <dl className="mt-4 grid gap-3 border-y border-sofra-line py-4 text-sm sm:grid-cols-2">
        <div><dt className="sofra-eyebrow text-sofra-muted">Payment</dt><dd className="mt-1">{verified.payment ? `${verified.payment.status === 'paid' ? 'Paid' : 'Unpaid'} · ${euro(verified.payment.amount_cents)}` : 'No payment record'}</dd></div>
        <div><dt className="sofra-eyebrow text-sofra-muted">Confirmed estimated ready</dt><dd className="mt-1 tabular-nums">{formatInZone(verified.estimated_ready_at_utc, branch?.timezone)}</dd></div>
        <div><dt className="sofra-eyebrow text-sofra-muted">Requested pickup</dt><dd className="mt-1 tabular-nums">{formatInZone(verified.requested_pickup_at_utc, branch?.timezone)}</dd></div>
        <div><dt className="sofra-eyebrow text-sofra-muted">Verified code</dt><dd className="mt-1 font-mono text-xs tracking-wider">{verified.status === 'completed' ? 'Used for this handover' : formatPickupCode(verifiedCode || '')}</dd></div>
        {verified.payment?.recorded_by && <div><dt className="sofra-eyebrow text-sofra-muted">Payment recorded by</dt><dd className="mt-1">{verified.payment.recorded_by.name}{verified.payment.paid_at_utc ? ` · ${formatInZone(verified.payment.paid_at_utc, branch?.timezone)}` : ''}</dd></div>}
        {verified.completed_by && <div><dt className="sofra-eyebrow text-sofra-muted">Completed by</dt><dd className="mt-1">{verified.completed_by.name}{verified.completed_at_utc ? ` · ${formatInZone(verified.completed_at_utc, branch?.timezone)}` : ''}</dd></div>}
      </dl>

      <ul className="divide-y divide-sofra-line/70">
        {verified.items.map((item) => <li key={item.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{item.quantity} × {item.product_name_snapshot}</p><span className="text-sm tabular-nums text-sofra-muted">{euro(item.line_total_cents)}</span></div>
          {item.options.length > 0 && <p className="mt-1 text-sm leading-5 text-sofra-muted">{item.options.map((option) => `${option.group_name_snapshot}: ${option.choice_name_snapshot}`).join(', ')}</p>}
          {item.note && <p className="mt-1.5 border-l-2 border-sofra-warning pl-2.5 text-sm leading-5 text-sofra-ink">Kitchen note: {item.note}</p>}
        </li>)}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canRecordPickupPayment(verified) && <button className={ui.primary} disabled={verifiedBusy || loading} onClick={() => void recordPayment(verified)}>{verifiedBusy ? 'Recording…' : `Record payment · ${euro(verified.total_cents)}`}</button>}
        {canConfirmPickupHandover(verified) && <button className={ui.primary} disabled={verifiedBusy || loading} onClick={() => void confirmHandover(verified)}>{verifiedBusy ? 'Completing…' : 'Confirm handover'}</button>}
        {verified.status === 'completed' && <p role="status" className="border-l-2 border-sofra-success bg-sofra-success-soft px-3 py-2 text-sm leading-6 text-sofra-success">This order is complete. The pickup code is no longer active.</p>}
        {verified.status === 'ready' && verified.payment?.status !== 'paid' && <p className="text-sm text-sofra-muted">Record the payment before confirming the handover.</p>}
        {verified.status !== 'ready' && verified.status !== 'completed' && <p role="status" className="border-l-2 border-sofra-warning bg-sofra-warning-soft px-3 py-2 text-sm leading-6 text-sofra-warning">This order is not ready. Handover stays disabled until the kitchen marks it ready.</p>}
      </div>
    </section>}

    <section className="mt-10" aria-labelledby="queue-heading">
      <SectionHeader
        id="queue-heading"
        eyebrow="Pickup queue"
        title="Ready for pickup"
        description="Ready orders at this branch. Verify the customer’s code before handing one over."
        actions={<p className="text-sm tabular-nums text-sofra-muted">{orders.length} {orders.length === 1 ? 'order' : 'orders'}</p>}
      />

      {loading && orders.length === 0
        ? <p role="status" className="mt-6 text-sm text-sofra-muted">Loading ready orders…</p>
        : orders.length === 0
          ? <EmptyState className="mt-6" title="No ready orders" description="Orders appear here after the kitchen marks every item complete, confirms packaging and marks the order ready." />
          : <ul className="mt-6 grid gap-4 xl:grid-cols-2">
            {orders.map((order) => {
              const countdown = readyCountdown(order.estimated_ready_at_utc, serverNow)
              return <li key={order.id} className={`${ui.card} border-l-2 border-l-sofra-success`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-2xl leading-tight text-sofra-teal">Order #{order.id}</h3>
                      <StatusBadge tone="success">Ready</StatusBadge>
                    </div>
                    <p className="mt-1.5 text-sm text-sofra-muted">{order.customer?.name ?? 'Customer'} · {order.pickup_mode === 'asap' ? 'As soon as possible' : 'Scheduled pickup'}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm font-semibold tabular-nums ${countdown.overdue ? 'text-sofra-error' : 'text-sofra-ink'}`}>{countdown.label}</p>
                    <p className="mt-0.5 text-xs tabular-nums text-sofra-muted">{formatInZone(order.estimated_ready_at_utc, branch?.timezone)}</p>
                  </div>
                </div>
                <p className="mt-3 border-y border-sofra-line py-3 text-sm text-sofra-muted">{order.items.length} {order.items.length === 1 ? 'item' : 'items'} · <span className="font-semibold tabular-nums text-sofra-ink">{euro(order.total_cents)}</span> · payment <span className={order.payment?.status === 'paid' ? 'font-semibold text-sofra-success' : 'font-semibold text-sofra-warning'}>{order.payment?.status === 'paid' ? 'paid' : 'unpaid'}</span></p>
                <button className={`${ui.secondary} mt-4`} onClick={() => { codeRef.current?.focus(); codeRef.current?.scrollIntoView({ block: 'center' }) }}>Enter this order’s code</button>
              </li>
            })}
          </ul>}
    </section>
  </main>
}
