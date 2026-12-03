import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { PickupCodePanel } from '../components/PickupCodePanel'
import { customerOrder, type CustomerOrderDetail } from '../lib/api'
import { errorMessage, ui } from '../lib/management-ui'
import { subscribeToOrder, subscribeToRealtimeState } from '../lib/realtime'
import {
  createCoalescedRunner,
  createLatestRequestGuard,
  didReconnect,
  isStaleOrderEvent,
  type ConnectionState,
} from '../lib/realtime-state'
import {
  formatInZone,
  readyCountdown,
  serverClockOffset,
  statusLabel,
} from '../lib/order-workflow'
import {
  customerStatusLabel,
  formatCustomerDateTime,
  paymentPresentation,
  pickupChoiceLabel,
} from '../lib/customer-display'
import { orderProgress, stageStateLabel } from '../lib/order-progress'
import { euro } from '../lib/public-menu'

export function OrderTrackingPage() {
  const { orderId } = useParams()
  const id = Number(orderId)
  const [order, setOrder] = useState<CustomerOrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const guard = useRef(createLatestRequestGuard())
  const previousConnection = useRef<ConnectionState | null>(null)
  const latestVersion = useRef(0)

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1) return
    const request = guard.current.begin()
    setLoading(true)
    try {
      const data = await customerOrder(id)
      if (!guard.current.isCurrent(request)) return
      latestVersion.current = Math.max(latestVersion.current, data.status_version)
      setOrder(data)
      setClockOffset(serverClockOffset(data.server_time_utc, Date.now()))
      setError('')
    } catch (cause) {
      if (guard.current.isCurrent(request)) setError(errorMessage(cause))
    } finally {
      if (guard.current.isCurrent(request)) setLoading(false)
    }
  }, [id])

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1) return
    const requestGuard = guard.current
    let active = true
    latestVersion.current = 0
    queueMicrotask(() => { if (active) void load() })
    return () => {
      active = false
      requestGuard.invalidate()
    }
  }, [id, load])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1) return
    const refreshGate = createCoalescedRunner()
    const unsubscribeOrder = subscribeToOrder(id, (event) => {
      if (isStaleOrderEvent(latestVersion.current, event.status_version)) return
      latestVersion.current = Math.max(latestVersion.current, event.status_version)
      refreshGate.request(() => load())
    })
    const unsubscribeState = subscribeToRealtimeState((state) => {
      setConnection(state)
      const reconnected = didReconnect(previousConnection.current, state)
      previousConnection.current = state
      if (reconnected) refreshGate.request(() => load())
    })
    return () => {
      unsubscribeOrder()
      unsubscribeState()
      refreshGate.dispose()
    }
  }, [id, load])

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><h1 className="text-3xl font-bold">Order tracking</h1><p className="mt-3 text-sofra-muted">That order address is not valid.</p><Link className="mt-6 inline-block font-semibold text-sofra-burgundy underline" to="/account">Back to account</Link></main>
  }

  if (loading && !order) {
    return <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-14"><p role="status" className="text-sofra-muted">Loading your order...</p></main>
  }

  if (!order) {
    return <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-14">
      <p className="text-sm font-semibold text-sofra-burgundy">Order tracking</p>
      <h1 className="mt-2 font-display text-3xl leading-tight text-sofra-teal">We could not load order #{id}</h1>
      <p role="alert" className="mt-4 border-l-2 border-sofra-error bg-sofra-error-soft p-4 text-sm leading-6 text-sofra-error">{error || 'The order is unavailable.'}</p>
      <div className="mt-6 flex flex-wrap gap-4"><button className={ui.secondary} onClick={() => void load()}>Try again</button><Link className="font-semibold text-sofra-burgundy underline" to="/account">Back to account</Link></div>
    </main>
  }

  const timezone = order.branch?.timezone
  const countdown = readyCountdown(order.estimated_ready_at_utc, now + clockOffset)
  const pending = order.status === 'pending'
  const progress = orderProgress(order.status, order.status_history)
  const requestedLabel = pickupChoiceLabel(order.pickup_mode, order.requested_pickup_at_utc, timezone)
  const readyLabel = formatCustomerDateTime(order.estimated_ready_at_utc, timezone)
  const placedLabel = formatCustomerDateTime(order.created_at, timezone)
  const paymentLabel = paymentPresentation(order.status, order.payment?.status)

  return <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
      <Link to="/account" className="text-sofra-burgundy underline">Account</Link>
      <Link to="/menu" className="text-sofra-burgundy underline">Browse menus</Link>
    </div>

    <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="sofra-eyebrow text-sofra-burgundy">{order.branch?.name ?? 'Sofra pickup'}{order.branch?.city ? ` · ${order.branch.city}` : ''}</p>
        <h1 tabIndex={-1} className="mt-2 font-display text-3xl leading-tight tracking-tight text-sofra-teal outline-none sm:text-4xl">Order #{order.id}</h1>
        <p className="mt-2 text-sofra-muted">{placedLabel ? `Placed ${placedLabel}` : 'Placed order'} · {requestedLabel}</p>
      </div>
      <div className="flex flex-col items-start gap-3">
        <ConnectionStatus state={connection} />
        <button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing...' : 'Refresh order'}</button>
      </div>
    </div>

    {error && <p role="alert" className="mt-6 rounded-sofra border border-sofra-sand bg-sofra-sand/40 p-4 text-sm text-sofra-ink">{error} The last loaded saved state remains visible.</p>}

    <section className={`${ui.card} mt-8`} aria-labelledby="status-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="sofra-eyebrow text-sofra-muted">Current status</p>
          <h2 id="status-heading" className="mt-2 font-display text-3xl leading-tight text-sofra-burgundy sm:text-4xl">{customerStatusLabel(order.status)}</h2>
        </div>
        <span className="inline-flex min-h-8 items-center border border-sofra-line px-2.5 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-sofra-muted">Order #{order.id}</span>
      </div>
      {pending && <p className="mt-4 rounded-sofra border border-sofra-sand bg-sofra-sand/40 p-3 text-sm leading-6 text-sofra-ink">The restaurant has not accepted this order yet. The requested pickup time is not confirmed until the restaurant accepts and sets an estimated ready time.</p>}
      {order.status === 'ready' && <p className="mt-4 border-l-2 border-sofra-success bg-sofra-success-soft p-3 text-sm leading-6 text-sofra-success">Your order is ready for pickup. Show your pickup code at the counter.</p>}
      {order.status === 'rejected' && <p className="mt-4 border-l-2 border-sofra-error bg-sofra-error-soft p-3 text-sm leading-6 text-sofra-error">The restaurant rejected this order. {paymentLabel}</p>}
      {order.status === 'cancelled' && <p className="mt-4 border-l-2 border-sofra-error bg-sofra-error-soft p-3 text-sm leading-6 text-sofra-error">This order was cancelled. {paymentLabel}</p>}

      <ol className="mt-7" aria-label="Order progress">
        {progress.stages.map((stage, index) => {
          const complete = stage.state === 'complete'
          const current = stage.state === 'current'
          const last = index === progress.stages.length - 1
          return <li key={stage.key} aria-current={current ? 'step' : undefined} className="relative flex gap-4 pb-6 last:pb-0">
            <span className="relative flex w-5 shrink-0 justify-center">
              {!last && <span aria-hidden="true" className={`absolute bottom-0 left-1/2 top-5 w-px -translate-x-1/2 ${complete ? 'bg-sofra-teal/35' : 'bg-sofra-line'}`} />}
              <span aria-hidden="true" className={`relative z-10 mt-0.5 flex h-4 w-4 items-center justify-center rounded-full border ${current ? 'border-sofra-burgundy bg-sofra-burgundy' : complete ? 'border-sofra-teal bg-sofra-teal' : 'border-sofra-line bg-sofra-paper'}`}>
                {complete && <span className="text-[0.55rem] font-bold leading-none text-sofra-ivory">✓</span>}
                {current && <span className="h-1.5 w-1.5 rounded-full bg-sofra-ivory" />}
              </span>
            </span>
            <div className="min-w-0 pb-0.5">
              <p className={`text-sm font-semibold ${current ? 'text-sofra-burgundy' : complete ? 'text-sofra-ink' : 'text-sofra-muted'}`}>
                {stage.label}{current ? <span aria-hidden="true"> · now</span> : null}
                <span className="sr-only"> — {stageStateLabel(stage.state)}</span>
              </p>
              <p className="mt-0.5 text-xs leading-5 text-sofra-muted">{stage.description}</p>
              {stage.changedAt && <time className="mt-0.5 block text-xs tabular-nums text-sofra-muted">{formatInZone(stage.changedAt, timezone)}</time>}
            </div>
          </li>
        })}
      </ol>
      {progress.terminal && <p className="mt-2 border-t border-sofra-line pt-4 text-sm leading-6 text-sofra-muted">This order stopped before collection. The steps above show how far it got.</p>}
    </section>

    <PickupCodePanel key={`${order.id}-${order.status_version}`} orderId={order.id} />

    <section className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Pickup times">
      <div className={`${ui.card} border-dashed`}>
        <h2 className="sofra-eyebrow text-sofra-muted">Requested pickup</h2>
        <p className="mt-2 text-lg font-semibold">{requestedLabel}</p>
        <p className="mt-1 text-sm leading-6 text-sofra-muted">{order.pickup_mode === 'asap' ? 'The branch sets an estimated ready time once it accepts the order.' : 'The time you asked for. Confirmation appears once the restaurant accepts.'}</p>
      </div>
      <div className={ui.card}>
        <h2 className="sofra-eyebrow text-sofra-muted">Confirmed estimated ready</h2>
        <p className="mt-2 text-lg font-semibold">{readyLabel ?? 'Waiting for the restaurant'}</p>
        <p className={countdown.overdue ? 'mt-1 text-sm font-semibold text-sofra-error' : 'mt-1 text-sm text-sofra-muted'}>{readyLabel ? countdown.label : 'The branch will set a time after accepting.'}</p>
        <p className="mt-1 text-xs leading-5 text-sofra-muted">The countdown uses the saved server deadline; it never marks the order ready by itself.</p>
      </div>
    </section>

    <section className={`${ui.card} mt-6`} aria-labelledby="preparation-heading">
      <h2 id="preparation-heading" className="font-display text-2xl leading-tight text-sofra-teal">Your dishes</h2>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="font-semibold text-sofra-muted">Preparation started</dt><dd>{formatCustomerDateTime(order.preparation_started_at_utc, timezone) ?? 'Not started yet'}</dd></div>
        <div><dt className="font-semibold text-sofra-muted">Order total</dt><dd className="tabular-nums">{euro(order.total_cents)}</dd></div>
        <div><dt className="font-semibold text-sofra-muted">Payment</dt><dd>{paymentLabel}</dd></div>
        <div><dt className="font-semibold text-sofra-muted">Items</dt><dd className="tabular-nums">{order.items.reduce((total, item) => total + item.quantity, 0)}</dd></div>
      </dl>
      <ul className="mt-4 divide-y divide-sofra-line border-y border-sofra-line">
        {order.items.map((item) => <li key={item.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{item.quantity} × {item.product_name_snapshot}</p><span className="text-sm tabular-nums text-sofra-muted">{euro(item.line_total_cents)}</span></div>
          {(item.options.length > 0 || item.note) && <p className="mt-1 text-sm text-sofra-muted">{item.options.map((option) => `${option.group_name_snapshot}: ${option.choice_name_snapshot}`).join(', ')}{item.note ? `${item.options.length ? ' · ' : ''}Note: ${item.note}` : ''}</p>}
        </li>)}
      </ul>
    </section>

    <section className={`${ui.card} mt-6`} aria-labelledby="pickup-heading">
      <h2 id="pickup-heading" className="font-display text-2xl leading-tight text-sofra-teal">Pickup instructions</h2>
      <p className="mt-3 text-sofra-muted">{order.branch?.pickup_instructions?.trim() || 'Collect your order at the restaurant pickup point and show your order number when asked.'}</p>
    </section>

    <details className={`${ui.card} mt-6`}><summary className="cursor-pointer font-display text-xl leading-tight text-sofra-burgundy">Full status and deadline history</summary>
      <ol className="mt-4 space-y-2 text-sm">
        {order.status_history.map((entry) => <li key={`status-${entry.version}`} className="rounded-sofra bg-sofra-paper p-3"><p className="font-semibold">{entry.from_status ? `${statusLabel(entry.from_status)} → ` : ''}{statusLabel(entry.to_status)}</p><p className="text-sofra-muted">{formatInZone(entry.changed_at_utc, timezone)}{entry.reason ? ` · ${entry.reason}` : ''}</p></li>)}
        {order.ready_time_history.map((entry, index) => <li key={`deadline-${index}`} className="rounded-sofra bg-sofra-sand/40 p-3"><p className="font-semibold">Estimated ready time changed</p><p className="text-sofra-muted">{formatInZone(entry.previous_ready_at_utc, timezone)} → {formatInZone(entry.new_ready_at_utc, timezone)}</p><p className="text-sofra-muted">{formatInZone(entry.changed_at_utc, timezone)} · {entry.reason}</p></li>)}
      </ol>
    </details>
  </main>
}
