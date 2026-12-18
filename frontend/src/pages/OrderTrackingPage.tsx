import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { BranchPickupCard } from '../components/BranchPickupCard'
import { CancelOrderDialog } from '../components/CancelOrderDialog'
import { LiveIndicator } from '../components/LiveIndicator'
import { PickupCodePanel } from '../components/PickupCodePanel'
import { buttonStyles } from '../components/ui/buttonStyles'
import { ApiError, cancelCustomerOrder, customerOrder, me, type CustomerOrderDetail, type Profile } from '../lib/api'
import { errorMessage } from '../lib/management-ui'
import { retryRealtimeConnection, subscribeToOrder, subscribeToRealtimeState } from '../lib/realtime'
import {
  createCoalescedRunner,
  createLatestRequestGuard,
  didReconnect,
  isStaleOrderEvent,
  type ConnectionState,
} from '../lib/realtime-state'
import { serverClockOffset } from '../lib/order-workflow'
import { formatCustomerTimeOrDate, orderCardTitle, paymentPresentation, pickupInstructionsFor } from '../lib/customer-display'
import { orderProgress, stageStateLabel, type ProgressStageState } from '../lib/order-progress'
import { cancelRefusedMessage, canCustomerCancel, liveIndicator, orderActivity, orderNotFoundCopy, pickupTimeCard, trackingSummary, type TrackingTone } from '../lib/order-tracking'
import { euro } from '../lib/public-menu'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

/** While live updates are down, try the socket again and re-read the order this often. */
const RETRY_INTERVAL_MS = 15_000
/** Without live updates at all, re-read the saved order this often. */
const POLL_INTERVAL_MS = 30_000

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function Check({ className = 'h-2.5 w-2.5' }: { className?: string }) {
  return <svg viewBox="0 0 12 12" aria-hidden="true" className={className} {...stroke}><path d="m2.5 6.5 2.2 2.2L9.5 3.5" /></svg>
}

/** Placed → Collected as five compact steps; the current one is marked, times shown where saved. */
function Stepper({ stages, onDark, timezone }: { stages: ProgressStageState[]; onDark: boolean; timezone?: string }) {
  return <ol aria-label="Order progress" className="grid grid-cols-5">
    {stages.map((stage, index) => {
      const complete = stage.state === 'complete'
      const current = stage.state === 'current'
      const reached = complete || current
      const time = reached ? formatCustomerTimeOrDate(stage.changedAt, timezone) : null
      const line = reached
        ? (onDark ? 'bg-sofra-saffron' : 'bg-sofra-teal')
        : (onDark ? 'bg-sofra-on-teal/30' : 'bg-sofra-line')
      const dot = current
        ? (onDark ? 'border-sofra-saffron bg-sofra-saffron text-sofra-teal-deep' : 'border-sofra-paprika bg-sofra-paprika text-sofra-on-paprika')
        : complete
          ? (onDark ? 'border-sofra-on-teal bg-sofra-on-teal text-sofra-teal' : 'border-sofra-teal bg-sofra-teal text-sofra-on-teal')
          : (onDark ? 'border-sofra-on-teal/50 bg-transparent' : 'border-sofra-line-strong bg-sofra-field')
      const label = current
        ? (onDark ? 'font-semibold text-sofra-on-teal' : 'font-semibold text-sofra-ink')
        : complete
          ? (onDark ? 'text-sofra-on-teal' : 'text-sofra-ink')
          : (onDark ? 'text-sofra-on-teal-muted' : 'text-sofra-muted')
      return <li key={stage.key} aria-current={current ? 'step' : undefined} className="relative flex min-w-0 flex-col items-center text-center">
        {index > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-[0.6875rem] h-0.5 w-full -translate-y-1/2 ${line}`} />}
        <span aria-hidden="true" className={`relative z-10 flex h-[1.375rem] w-[1.375rem] items-center justify-center rounded-full border-2 ${dot}`}>
          {complete && <Check />}
          {current && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
        </span>
        <span className={`mt-1.5 block max-w-full truncate text-[0.6875rem] tracking-tight min-[400px]:text-xs min-[400px]:tracking-normal ${label}`}>
          {stage.label}
          <span className="sr-only"> — {stageStateLabel(stage.state)}{time ? `, ${time}` : ''}</span>
        </span>
        {time && <span aria-hidden="true" className={`block text-[0.6875rem] tabular-nums ${onDark ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{time}</span>}
      </li>
    })}
  </ol>
}

const CARD_TONE: Record<TrackingTone, string> = {
  progress: 'border border-sofra-line bg-sofra-field text-sofra-ink shadow-sofra',
  ready: 'bg-sofra-teal text-sofra-on-teal shadow-sofra-lg',
  done: 'border border-sofra-line bg-sofra-field text-sofra-ink shadow-sofra-sm',
  stopped: 'border border-sofra-line bg-sofra-ivory text-sofra-ink',
}

export function OrderTrackingPage() {
  const { orderId } = useParams()
  const id = Number(orderId)
  useDocumentTitle(Number.isInteger(id) && id > 0 ? pageTitle(`Order #${id}`) : pageTitle('Order'))
  const [order, setOrder] = useState<CustomerOrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  const [downSince, setDownSince] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const [cancelNotice, setCancelNotice] = useState('')
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [switching, setSwitching] = useState(false)
  const [switchError, setSwitchError] = useState('')
  // Who the server says is signed in, read when the order won't open: another tab may have signed in as someone else.
  const [signedInAs, setSignedInAs] = useState<Profile | null | undefined>(undefined)

  // Staff signed in on this tab: sign out first, then come back here once the customer signs in.
  async function signInAsCustomer() {
    setSwitching(true)
    setSwitchError('')
    try {
      await signOut()
      navigate('/login', { state: { from: `/orders/${id}` } })
    } catch {
      setSwitchError('Could not sign out. Please try again.')
      setSwitching(false)
    }
  }
  const guard = useRef(createLatestRequestGuard())
  const previousConnection = useRef<ConnectionState | null>(null)
  const latestVersion = useRef(0)
  const refreshGate = useRef<ReturnType<typeof createCoalescedRunner> | null>(null)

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
      setNotFound(false)
    } catch (cause) {
      if (!guard.current.isCurrent(request)) return
      const missing = cause instanceof ApiError && cause.status === 404
      if (missing) {
        const account = await me().catch(() => undefined)
        if (!guard.current.isCurrent(request)) return
        setSignedInAs(account)
        // Shown before, but no longer this account's (say, staff signed in in another tab): stop showing it.
        setOrder(null)
      }
      setNotFound(missing)
      setError(errorMessage(cause))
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

  // Listen for live updates only once this customer's order has loaded: an
  // order that can't be opened (someone else's, or missing) has no channel to join.
  const orderLoaded = order?.id === id

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1 || !orderLoaded) return
    const gate = createCoalescedRunner()
    refreshGate.current = gate
    const unsubscribeOrder = subscribeToOrder(id, (event) => {
      if (isStaleOrderEvent(latestVersion.current, event.status_version)) return
      latestVersion.current = Math.max(latestVersion.current, event.status_version)
      gate.request(() => load())
    })
    const unsubscribeState = subscribeToRealtimeState((state) => {
      setConnection(state)
      setDownSince((since) => (state === 'connected' || state === 'unconfigured' ? null : since ?? Date.now()))
      const reconnected = didReconnect(previousConnection.current, state)
      previousConnection.current = state
      if (reconnected) gate.request(() => load())
    })
    return () => {
      unsubscribeOrder()
      unsubscribeState()
      gate.dispose()
      refreshGate.current = null
    }
  }, [id, load, orderLoaded])

  const live = connection === 'connected'

  // A clock for the ready-time countdown; it ticks faster while the connection
  // is down so the reconnecting notice appears and clears on time.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), live ? 30_000 : 5_000)
    return () => window.clearInterval(timer)
  }, [live])

  // Retry automatically while live updates are down, and keep the saved order
  // fresh in the meantime. Without a live transport at all, poll gently.
  useEffect(() => {
    if (live || !Number.isInteger(id) || id < 1) return
    const unconfigured = connection === 'unconfigured'
    const timer = window.setInterval(() => {
      if (!unconfigured) retryRealtimeConnection()
      refreshGate.current?.request(() => load())
    }, unconfigured ? POLL_INTERVAL_MS : RETRY_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [live, connection, id, load])

  // Coming back online or back to the tab: reconnect now and re-read the
  // order, rather than waiting for the socket library's back-off.
  useEffect(() => {
    if (!Number.isInteger(id) || id < 1) return
    const nudge = () => {
      retryRealtimeConnection()
      refreshGate.current?.request(() => load())
    }
    const onVisible = () => { if (document.visibilityState === 'visible') nudge() }
    window.addEventListener('online', nudge)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', nudge)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [id, load])

  function refreshNow() {
    retryRealtimeConnection()
    void load()
  }

  async function confirmCancel() {
    if (!order) return
    setCancelling(true)
    setCancelError('')
    try {
      const cancelled = await cancelCustomerOrder(order.id)
      latestVersion.current = Math.max(latestVersion.current, cancelled.status_version)
      setOrder(cancelled)
      setCancelNotice('')
      setCancelOpen(false)
      document.getElementById('status-heading')?.focus()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        // The restaurant moved first. Show what is true now and say why.
        setCancelOpen(false)
        try {
          const current = await customerOrder(order.id)
          latestVersion.current = Math.max(latestVersion.current, current.status_version)
          setOrder(current)
          setCancelNotice(cancelRefusedMessage(current.status, Boolean(current.branch?.contact_phone?.trim())))
        } catch {
          setCancelNotice(cancelRefusedMessage('accepted', Boolean(order.branch?.contact_phone?.trim())))
          void load()
        }
        document.getElementById('status-heading')?.focus()
      } else {
        setCancelError(`We couldn’t cancel your order. ${errorMessage(cause)}`)
      }
    } finally {
      setCancelling(false)
    }
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6">
      <h1 className="font-display text-3xl text-sofra-teal">We can’t find that order</h1>
      <p className="mt-3 text-sofra-muted">The link doesn’t point to an order. Your orders are on your account page.</p>
      <Link className={buttonStyles({ variant: 'secondary', className: 'mt-6' })} to="/account">Go to your orders</Link>
    </main>
  }

  if (loading && !order) {
    return <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6" aria-busy="true">
      <p role="status" className="text-sofra-muted">Loading your order...</p>
      <div aria-hidden="true" className="mt-6 h-56 animate-pulse rounded-sofra-lg bg-sofra-ivory motion-reduce:animate-none" />
    </main>
  }

  if (!order && notFound) {
    const copy = orderNotFoundCopy(signedInAs === undefined ? user : signedInAs)
    return <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6">
      <h1 className="font-display text-3xl leading-tight text-sofra-teal">{copy.title}</h1>
      <p className="mt-4 text-base leading-7 text-sofra-muted">{copy.body}</p>
      {switchError && <p role="alert" className="mt-4 rounded-sofra bg-sofra-error-soft p-4 text-sm leading-6 text-sofra-error">{switchError}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {copy.staffName
          ? <>
            <button type="button" className={buttonStyles({ variant: 'primary' })} disabled={switching} onClick={() => void signInAsCustomer()}>{switching ? 'Signing out…' : 'Sign in as the customer'}</button>
            <Link className="sofra-link" to="/account">Stay signed in as {copy.staffName}</Link>
          </>
          : <Link className={buttonStyles({ variant: 'primary' })} to="/account">Go to your orders</Link>}
      </div>
    </main>
  }

  if (!order) {
    return <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6">
      <h1 className="font-display text-3xl leading-tight text-sofra-teal">We couldn’t load order #{id}</h1>
      <p role="alert" className="mt-4 rounded-sofra bg-sofra-error-soft p-4 text-sm leading-6 text-sofra-error">{error || 'The order is unavailable.'}</p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button type="button" className={buttonStyles({ variant: 'primary' })} onClick={() => void load()}>Try again</button>
        <Link className="sofra-link" to="/account">Go to your orders</Link>
      </div>
    </main>
  }

  const timezone = order.branch?.timezone
  const serverNow = now + clockOffset
  const summary = trackingSummary(order, serverNow)
  const timeCard = pickupTimeCard(order, serverNow)
  const progress = orderProgress(order.status, order.status_history)
  const activity = orderActivity(order)
  const indicator = liveIndicator(connection, downSince, now)
  const { title, place } = orderCardTitle(order)
  const placed = formatCustomerTimeOrDate(order.created_at, timezone)
  const ready = summary.tone === 'ready'
  const stopped = summary.tone === 'stopped'
  const codeLive = ['pending', 'accepted', 'preparing'].includes(order.status)
  const phone = order.branch?.contact_phone?.trim() || null
  const itemCount = order.items.reduce((total, item) => total + item.quantity, 0)

  return <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
    <Link to="/account" className="sofra-link text-sm">← Your orders</Link>

    <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-8">
      <div className="min-w-0 space-y-5">
        <section aria-labelledby="status-heading" className={`rounded-sofra-lg p-5 sm:p-7 ${CARD_TONE[summary.tone]}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 tabIndex={-1} className={`font-display text-lg leading-snug outline-none ${ready ? 'text-sofra-on-teal' : 'text-sofra-teal'}`}>{title}</h1>
              {place && <p className={`text-sm ${ready ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{place}</p>}
            </div>
            {!stopped && summary.tone !== 'done' && <LiveIndicator state={indicator} onDark={ready} refreshing={loading} onRefresh={refreshNow} />}
          </div>

          <h2 id="status-heading" tabIndex={-1} className={`mt-5 flex items-center outline-none gap-3 font-display text-4xl leading-none tracking-tight sm:text-5xl ${ready ? 'text-sofra-on-teal' : stopped ? 'text-sofra-ink' : 'text-sofra-teal'}`}>
            {summary.status}
          </h2>
          <p className={`mt-3 text-lg leading-7 ${ready ? 'text-sofra-on-teal' : 'text-sofra-ink'}`}>{summary.lead}</p>
          {summary.reason && <p className="mt-2 text-sofra-ink"><span className="text-sofra-muted">Reason given: </span>{summary.reason}</p>}
          {summary.next && (ready || stopped) && <p className={`mt-1 ${ready ? 'text-xl font-semibold text-sofra-on-teal' : 'text-sofra-ink'}`}>{summary.next}</p>}

          {ready && <div className="mt-5"><PickupCodePanel key={`hero-${order.id}-${order.status_version}`} orderId={order.id} variant="hero" /></div>}

          {stopped && <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/menu" className={buttonStyles({ variant: 'primary' })}>Browse menus</Link>
            {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="sofra-link">Call the restaurant</a>}
          </div>}

          {canCustomerCancel(order) && !cancelNotice && <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => { setCancelError(''); setCancelOpen(true) }} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Cancel order</button>
            <p className="text-sm text-sofra-muted">Possible until the restaurant accepts it.</p>
          </div>}

          {summary.tone === 'done' && <div className="mt-6"><Link to={`/menu/${order.branch_id}`} className={buttonStyles({ variant: 'secondary' })}>Order again</Link></div>}

          {!stopped && <div className={`mt-7 border-t pt-5 ${ready ? 'border-sofra-on-teal/20' : 'border-sofra-line'}`}>
            <Stepper stages={progress.stages} onDark={ready} timezone={timezone} />
          </div>}

          {indicator === 'failed' && !stopped && summary.tone !== 'done' && <p className={`mt-5 text-sm ${ready ? 'text-sofra-on-teal' : 'text-sofra-muted'}`}>We couldn’t reconnect for live updates. Refresh to see the latest.</p>}
        </section>

        {cancelNotice && <p role="alert" className="rounded-sofra border border-sofra-line bg-sofra-ivory p-4 text-sm leading-6 text-sofra-ink">{cancelNotice}</p>}

        {error && <p role="alert" className="rounded-sofra bg-sofra-warning-soft p-4 text-sm leading-6 text-sofra-warning">We couldn’t check for updates just now. You’re seeing the last update.</p>}

        {timeCard && <section aria-labelledby="pickup-time-heading" className="rounded-sofra-lg border border-sofra-line bg-sofra-field p-5 shadow-sofra-sm sm:p-6">
          <h2 id="pickup-time-heading" className="text-sm font-semibold text-sofra-muted">{timeCard.label}</h2>
          <p className="mt-1 font-display text-3xl tabular-nums leading-tight text-sofra-ink">{timeCard.value}</p>
          {timeCard.detail && <p className={`mt-1.5 text-sm ${timeCard.late ? 'font-semibold text-sofra-warning' : 'text-sofra-muted'}`}>{timeCard.detail}</p>}
          {timeCard.late && summary.next && <p className="mt-1 text-sm text-sofra-muted">{summary.next}</p>}
        </section>}

        {codeLive && <PickupCodePanel key={`code-${order.id}-${order.status_version}`} orderId={order.id} variant="compact" />}
      </div>

      <div className="min-w-0 space-y-5">
        {order.branch && <BranchPickupCard
          branch={order.branch}
          idPrefix="order"
          title={stopped || summary.tone === 'done' ? `${order.branch.name} branch` : 'Where to collect'}
          subtitle={stopped || summary.tone === 'done' ? undefined : order.branch.name}
          instructions={stopped || summary.tone === 'done' ? null : pickupInstructionsFor(order.branch.pickup_instructions, order.payment?.status)}
        />}

        <section aria-labelledby="preparation-heading" className="rounded-sofra border border-sofra-line bg-sofra-field p-5">
          <h2 id="preparation-heading" className="font-display text-lg text-sofra-teal">Your order</h2>
          <p className="mt-0.5 text-sm text-sofra-muted">{[`${itemCount} ${itemCount === 1 ? 'item' : 'items'}`, placed ? `placed at ${placed}` : null].filter(Boolean).join(' · ')}</p>
          <ul className="mt-4 space-y-3">
            {order.items.map((item) => <li key={item.id} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0"><span className="tabular-nums text-sofra-muted">{item.quantity}×</span> <span className="font-semibold text-sofra-ink">{item.product_name_snapshot}</span></p>
                <span className="shrink-0 tabular-nums text-sofra-ink">{euro(item.line_total_cents)}</span>
              </div>
              {(item.options.length > 0 || item.note) && <p className="mt-0.5 pl-6 leading-5 text-sofra-muted">{item.options.map((option) => option.choice_name_snapshot).join(', ')}{item.note ? `${item.options.length ? ' · ' : ''}“${item.note}”` : ''}</p>}
            </li>)}
          </ul>
          <dl className="mt-4 border-t border-dashed border-sofra-line-strong pt-4 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="font-semibold text-sofra-ink">Total</dt>
              <dd className="text-lg font-semibold tabular-nums text-sofra-ink">{euro(order.total_cents)}</dd>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <dt className="text-sofra-muted">Payment</dt>
              <dd className="text-right text-sofra-ink">{paymentPresentation(order.status, order.payment?.status)}</dd>
            </div>
          </dl>
        </section>

        {activity.length > 0 && <details className="group rounded-sofra border border-sofra-line bg-sofra-field">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 font-display text-lg text-sofra-teal [&::-webkit-details-marker]:hidden">
            Order activity
            <span aria-hidden="true" className="text-sm font-sans font-semibold text-sofra-paprika-text"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
          </summary>
          <ol className="space-y-3 border-t border-sofra-line p-5 text-sm">
            {activity.map((entry) => <li key={entry.key} className="flex gap-3">
              <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sofra-line-strong" />
              <div className="min-w-0">
                <p className="font-semibold text-sofra-ink">{entry.title}</p>
                <p className="text-sofra-muted">{[entry.when, entry.detail].filter(Boolean).join(' · ')}</p>
              </div>
            </li>)}
          </ol>
        </details>}
      </div>
    </div>

    {cancelOpen && <CancelOrderDialog
      restaurant={order.restaurant?.name?.trim() || 'The restaurant'}
      busy={cancelling}
      error={cancelError}
      onConfirm={() => void confirmCancel()}
      onDismiss={() => setCancelOpen(false)}
    />}
  </main>
}
