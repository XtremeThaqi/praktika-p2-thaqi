import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Feedback } from '../components/ManagementUI'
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
import { type ConnectionState } from '../lib/realtime-state'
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
    const unsubscribeOrders = subscribeToManagerOrders(id, () => { void loadRef.current() })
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

  if (!Number.isInteger(id) || id < 1) return <main className="mx-auto max-w-6xl px-6 py-14">Invalid branch address.</main>
  if (!canHandle) return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14"><h1 className="text-3xl font-bold">Pickup station</h1><p className="mt-3 text-stone-700">You do not have pickup access to this branch.</p></main>

  const serverNow = now + clockOffset
  const verifiedBusy = verified ? busyOrder === verified.id : false

  return <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
      <Link to="/account" className="text-orange-800 underline">Account</Link>
      <span className="text-stone-500">Pickup station</span>
    </div>
    <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-orange-800">{branch?.restaurant.name ?? 'Sofra pickup'}</p>
        <h1 tabIndex={-1} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Pickup {branch ? `at ${branch.name}` : 'station'}</h1>
        <p className="mt-2 max-w-2xl text-stone-700">Verify the customer's QR or manual code, record payment at pickup, then confirm the handover. Scanning or verifying never completes an order by itself.</p>
      </div>
      <div className="flex flex-col items-start gap-3">
        <ConnectionStatus state={connection} />
        <button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing...' : 'Refresh queue'}</button>
      </div>
    </div>
    <div className="mt-6"><Feedback error={error} success={success} /></div>

    <section className={`${ui.card} mt-6`} aria-labelledby="verify-heading">
      <h2 id="verify-heading" className="text-xl font-bold">Verify a pickup code</h2>
      <form className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end" noValidate onSubmit={(event) => void verifyCode(event)}>
        <div>
          <label htmlFor="pickup-code" className="block text-sm font-semibold text-stone-800">Pickup code</label>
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
            className={ui.input}
          />
          <p id="pickup-code-hint" className="mt-1 text-xs text-stone-600">24 characters. Spaces, dashes and lowercase letters are accepted. The server checks the code against this branch.</p>
          {codeError && <p id="pickup-code-error" role="alert" className="mt-2 text-sm font-semibold text-red-800">{codeError}</p>}
        </div>
        <button type="submit" className={ui.primary} disabled={verifying}>{verifying ? 'Verifying…' : 'Verify code'}</button>
      </form>
    </section>

    {verified && <section className={`${ui.card} mt-6 border-orange-200`} aria-labelledby="verified-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="verified-heading" className="text-xl font-bold">Order #{verified.id}</h2>
          <p className="mt-1 text-sm text-stone-600">{verified.customer?.name ?? 'Customer'} · {verified.pickup_mode === 'asap' ? 'ASAP' : 'Scheduled'} · {statusLabel(verified.status)}</p>
        </div>
        <p className="text-lg font-bold tabular-nums">{euro(verified.total_cents)}</p>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="font-semibold text-stone-600">Payment</dt><dd>{verified.payment ? `${verified.payment.status === 'paid' ? 'Paid' : 'Unpaid'} · ${euro(verified.payment.amount_cents)}` : 'No payment record'}</dd></div>
        <div><dt className="font-semibold text-stone-600">Confirmed estimated ready</dt><dd>{formatInZone(verified.estimated_ready_at_utc, branch?.timezone)}</dd></div>
        <div><dt className="font-semibold text-stone-600">Requested pickup</dt><dd>{formatInZone(verified.requested_pickup_at_utc, branch?.timezone)}</dd></div>
        <div><dt className="font-semibold text-stone-600">Verified code</dt><dd className="font-mono text-xs tracking-wider">{verified.status === 'completed' ? 'Used for this handover' : formatPickupCode(verifiedCode || '')}</dd></div>
        {verified.payment?.recorded_by && <div><dt className="font-semibold text-stone-600">Payment recorded by</dt><dd>{verified.payment.recorded_by.name}{verified.payment.paid_at_utc ? ` · ${formatInZone(verified.payment.paid_at_utc, branch?.timezone)}` : ''}</dd></div>}
        {verified.completed_by && <div><dt className="font-semibold text-stone-600">Completed by</dt><dd>{verified.completed_by.name}{verified.completed_at_utc ? ` · ${formatInZone(verified.completed_at_utc, branch?.timezone)}` : ''}</dd></div>}
      </dl>

      <ul className="mt-4 divide-y divide-stone-200 border-y border-stone-200">
        {verified.items.map((item) => <li key={item.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{item.quantity} × {item.product_name_snapshot}</p><span className="text-sm tabular-nums text-stone-600">{euro(item.line_total_cents)}</span></div>
          {item.options.length > 0 && <p className="mt-1 text-sm text-stone-600">{item.options.map((option) => `${option.group_name_snapshot}: ${option.choice_name_snapshot}`).join(', ')}</p>}
          {item.note && <p className="mt-1 text-sm text-amber-900">Note: {item.note}</p>}
        </li>)}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canRecordPickupPayment(verified) && <button className={ui.primary} disabled={verifiedBusy || loading} onClick={() => void recordPayment(verified)}>{verifiedBusy ? 'Recording…' : `Record payment · ${euro(verified.total_cents)}`}</button>}
        {canConfirmPickupHandover(verified) && <button className={ui.primary} disabled={verifiedBusy || loading} onClick={() => void confirmHandover(verified)}>{verifiedBusy ? 'Completing…' : 'Confirm handover'}</button>}
        {verified.status === 'completed' && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">This order is complete. The pickup code is no longer active.</p>}
        {verified.status === 'ready' && verified.payment?.status !== 'paid' && <p className="text-sm text-stone-700">Record the payment before confirming the handover.</p>}
        {verified.status !== 'ready' && verified.status !== 'completed' && <p role="status" className="text-sm text-amber-900">This order is not ready. Handover stays disabled until the kitchen marks it ready.</p>}
      </div>
    </section>}

    <section className="mt-10" aria-labelledby="queue-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="queue-heading" className="text-2xl font-bold">Ready for pickup</h2><p className="mt-1 text-sm text-stone-600">Ready orders at this branch. Verify the customer's code before handing one over.</p></div>
        <p className="text-sm text-stone-600">{orders.length} {orders.length === 1 ? 'order' : 'orders'}</p>
      </div>

      {loading && orders.length === 0 ? <p role="status" className="mt-6 text-stone-600">Loading ready orders…</p> : orders.length === 0 ? <section className={`${ui.card} mt-6`}><h3 className="text-lg font-bold">No ready orders</h3><p className="mt-2 text-stone-600">Orders appear here after the kitchen marks every item complete, confirms packaging and marks the order ready.</p></section> : <ul className="mt-6 grid gap-5 xl:grid-cols-2">
        {orders.map((order) => {
          const countdown = readyCountdown(order.estimated_ready_at_utc, serverNow)
          return <li key={order.id} className={ui.card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="text-xl font-bold">Order #{order.id}</h3><p className="mt-1 text-sm text-stone-600">{order.customer?.name ?? 'Customer'} · {order.pickup_mode === 'asap' ? 'ASAP' : 'Scheduled'}</p></div>
              <div className="text-right"><p className={`font-semibold ${countdown.overdue ? 'text-red-800' : 'text-stone-800'}`}>{countdown.label}</p><p className="text-xs text-stone-500">{formatInZone(order.estimated_ready_at_utc, branch?.timezone)}</p></div>
            </div>
            <p className="mt-3 text-sm text-stone-700">{order.items.length} {order.items.length === 1 ? 'item' : 'items'} · <span className="font-semibold tabular-nums">{euro(order.total_cents)}</span> · payment <span className={order.payment?.status === 'paid' ? 'font-semibold text-emerald-800' : 'font-semibold text-amber-900'}>{order.payment?.status === 'paid' ? 'paid' : 'unpaid'}</span></p>
            <button className={`${ui.secondary} mt-4`} onClick={() => { codeRef.current?.focus(); codeRef.current?.scrollIntoView({ block: 'center' }) }}>Enter this order's code</button>
          </li>
        })}
      </ul>}
    </section>
  </main>
}
