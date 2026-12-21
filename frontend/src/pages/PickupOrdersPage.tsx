import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Feedback } from '../components/ManagementUI'
import { PickupQrScanner } from '../components/PickupQrScanner'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { orderStatusTone, paymentStatusTone } from '../lib/status-tone'
import { ApiError, staffBranchContext, type StaffBranchContext } from '../lib/api'
import { errorMessage, ui } from '../lib/management-ui'
import { formatInZone, serverClockOffset, statusLabel } from '../lib/order-workflow'
import { byDeadline, itemCount, pickupLine } from '../lib/staff-display'
import {
  canHandOverNow,
  formatPickupCode,
  handoverLabel,
  isCompleteCodeEnding,
  isCompletePickupCode,
  normalizeCodeEnding,
  normalizePickupCode,
  pickupStation,
  type PickupOrder,
} from '../lib/pickup'
import { subscribeToManagerOrders, subscribeToRealtimeState } from '../lib/realtime'
import { createCoalescedRunner, didReconnect, pollWhileVisible, STAFF_ORDERS_POLL_MS, type ConnectionState } from '../lib/realtime-state'
import { euro } from '../lib/public-menu'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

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
  // An order picked from the ready list, confirmed with only the last 4 characters of its code.
  const [picked, setPicked] = useState<number | null>(null)
  const [endingInput, setEndingInput] = useState('')
  const [endingError, setEndingError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [clockOffset, setClockOffset] = useState(0)
  const [connection, setConnection] = useState<ConnectionState>('reconnecting')
  useDocumentTitle(pageTitle('Pickup counter', branch?.name))
  const requestId = useRef(0)
  const codeRef = useRef<HTMLInputElement>(null)
  const feedbackRef = useRef<HTMLDivElement>(null)
  const scanButtonRef = useRef<HTMLButtonElement>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const focusAfterScanner = useRef<HTMLElement | null>(null)

  // Runs after the scanner dialog has closed and handed focus back, so this focus wins.
  useEffect(() => {
    if (scannerOpen || !focusAfterScanner.current) return
    focusAfterScanner.current.focus()
    focusAfterScanner.current = null
  }, [scannerOpen])
  const previousConnection = useRef<ConnectionState | null>(null)
  const membership = user?.memberships.find((entry) => entry.branch_id === id && entry.role === 'pickup')
  const canHandle = Boolean(user && (user.is_platform_admin || membership))

  // The code field is the station's starting point: focus it once the page opens.
  useEffect(() => {
    if (canHandle) codeRef.current?.focus({ preventScroll: true })
  }, [canHandle])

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
    const stopPolling = pollWhileVisible(() => refreshGate.request(() => loadRef.current()), STAFF_ORDERS_POLL_MS)
    return () => {
      unsubscribeOrders()
      unsubscribeState()
      stopPolling()
      refreshGate.dispose()
    }
  }, [canHandle, id])

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await checkCode(codeInput)
  }

  function closeScanner(next: HTMLElement | null) {
    focusAfterScanner.current = next
    setScannerOpen(false)
  }

  function scanned(code: string) {
    closeScanner(codeRef.current)
    setCodeInput(formatPickupCode(code))
    setCodeError('')
    void checkCode(code)
  }

  async function checkCode(entered: string) {
    if (verifying) return
    const normalized = normalizePickupCode(entered)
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
      setSuccess(`Code matches order #${order.id}.`)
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

  async function handOver(order: PickupOrder) {
    if (busyOrder !== null || !verifiedCode) return
    setBusyOrder(order.id)
    setError('')
    setSuccess('')
    try {
      await pickupStation.payAndHandover(id, order.id, verifiedCode)
      await handedOver(order.id)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load()
      setError(errorMessage(cause))
    } finally {
      setBusyOrder(null)
    }
  }

  function pick(orderId: number) {
    setPicked(picked === orderId ? null : orderId)
    setEndingInput('')
    setEndingError('')
  }

  async function handOverByEnding(event: FormEvent<HTMLFormElement>, order: PickupOrder) {
    event.preventDefault()
    if (busyOrder !== null) return
    if (!isCompleteCodeEnding(endingInput)) {
      setEndingError('Type the last 4 characters of the customer’s code.')
      return
    }
    setBusyOrder(order.id)
    setEndingError('')
    setError('')
    setSuccess('')
    try {
      await pickupStation.payAndHandoverByEnding(id, order.id, normalizeCodeEnding(endingInput))
      await handedOver(order.id)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) setEndingError(`That doesn’t match order #${order.id}. Check the code with the customer.`)
      else {
        if (cause instanceof ApiError && cause.status === 409) await load()
        setError(errorMessage(cause))
      }
    } finally {
      setBusyOrder(null)
    }
  }

  // One message only; the order leaves the ready list and the code field is ready for the next customer.
  async function handedOver(orderId: number) {
    setVerified(null)
    setVerifiedCode('')
    setCodeInput('')
    setPicked(null)
    setEndingInput('')
    setSuccess(`Order #${orderId} handed over.`)
    await load()
    codeRef.current?.focus({ preventScroll: true })
    feedbackRef.current?.scrollIntoView({ block: 'center' })
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader title="Branch not found" description="Choose a branch from your account to open its pickup counter." /></main>
  }
  if (!canHandle) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" title="You don’t have pickup access to this branch." description="Ask the restaurant manager for pickup access, or choose another branch from your account." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const serverNow = now + clockOffset
  const verifiedBusy = verified ? busyOrder === verified.id : false
  const navItems = [
    { label: 'Pickup', to: `/pickup/branches/${id}`, active: true },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-6 sm:py-10">
    <StaffNav items={navItems} label="Pickup workspace" trailing={<ConnectionStatus state={connection} />} />

    <div className="mt-6">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Pickup'}
        title={branch ? `Pickup · ${branch.name}` : 'Pickup'}
        description="Scan or type the customer’s code, or pick the order below and type the last 4 characters. One tap then takes the payment and hands it over."
        actions={<button className={ui.secondary} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh'}</button>}
      />
    </div>

    <div ref={feedbackRef} className="mt-5 space-y-2"><Feedback error={error} success={success} /></div>

    <section className={`${ui.card} mt-6 border-2 border-sofra-teal/30`} aria-labelledby="verify-heading">
      <h2 id="verify-heading" className="font-display text-2xl leading-tight text-sofra-teal sm:text-3xl">Pickup code</h2>
      <form className="mt-4 grid gap-3 md:grid-cols-[1fr_auto] md:items-start" noValidate onSubmit={(event) => void verifyCode(event)}>
        <div>
          <label htmlFor="pickup-code" className="sr-only">Pickup code</label>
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
            placeholder="0000 0000 0000 …"
            aria-invalid={Boolean(codeError)}
            aria-describedby={codeError ? 'pickup-code-error pickup-code-hint' : 'pickup-code-hint'}
            className={`${ui.input} min-h-16 font-mono text-xl tracking-wider sm:text-2xl`}
          />
          <p id="pickup-code-hint" className="mt-2 text-sm leading-5 text-sofra-muted">The 24 characters under the customer’s QR code. Spaces and dashes are fine.</p>
          {codeError && <p id="pickup-code-error" role="alert" className="mt-2 border-l-4 border-sofra-error bg-sofra-error-soft px-3 py-2 text-base leading-6 text-sofra-error">{codeError}</p>}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
          <button type="submit" className={`${ui.primary} min-h-16 px-8 text-base`} disabled={verifying}>{verifying ? 'Checking…' : 'Check code'}</button>
          <button ref={scanButtonRef} type="button" className={`${ui.secondary} min-h-16 px-8 text-base`} disabled={verifying} onClick={() => { setCodeError(''); setScannerOpen(true) }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" /><path d="M8 8h3v3H8zM13 13h3v3h-3zM13 8h3M8 16h3" /></svg>
            Scan QR code
          </button>
        </div>
      </form>
      {scannerOpen && <PickupQrScanner onCode={scanned} onClose={(typeInstead) => closeScanner(typeInstead ? codeRef.current : scanButtonRef.current)} />}
    </section>

    {verified && <section className={`${ui.card} mt-6 border-l-4 border-l-sofra-teal`} aria-labelledby="verified-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="verified-heading" className="font-display text-4xl leading-none text-sofra-teal"><span className="sr-only">Order </span>#{verified.id}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-base text-sofra-ink">
            <StatusBadge tone={orderStatusTone(verified.status)}>{statusLabel(verified.status)}</StatusBadge>
            <StatusBadge tone={paymentStatusTone(verified.payment?.status)}>{verified.payment?.status === 'paid' ? 'Paid' : verified.payment ? 'Not paid yet' : 'No payment record'}</StatusBadge>
            <span>{verified.customer?.name ?? 'Customer'}</span>
          </p>
        </div>
        <p className="shrink-0 font-display text-3xl tabular-nums text-sofra-ink">{euro(verified.total_cents)}</p>
      </div>

      <dl className="mt-4 grid gap-3 border-y border-sofra-line py-4 text-sm sm:grid-cols-2">
        <div><dt className="font-semibold text-sofra-muted">Pickup</dt><dd className="mt-1 tabular-nums">{pickupLine(verified.pickup_mode, verified.requested_pickup_at_utc, branch?.timezone, serverNow)}</dd></div>
        {verified.estimated_ready_at_utc && <div><dt className="font-semibold text-sofra-muted">Ready by</dt><dd className="mt-1 tabular-nums">{formatInZone(verified.estimated_ready_at_utc, branch?.timezone, serverNow)}</dd></div>}
        <div><dt className="font-semibold text-sofra-muted">Payment</dt><dd className="mt-1">{verified.payment ? `${verified.payment.status === 'paid' ? 'Paid' : 'Not paid yet'} · ${euro(verified.payment.amount_cents)}` : 'No payment record'}{verified.payment?.recorded_by ? ` · taken by ${verified.payment.recorded_by.name}` : ''}{verified.payment?.paid_at_utc ? ` at ${formatInZone(verified.payment.paid_at_utc, branch?.timezone, serverNow)}` : ''}</dd></div>
        <div><dt className="font-semibold text-sofra-muted">Code</dt><dd className="mt-1 font-mono text-xs tracking-wider">{formatPickupCode(verifiedCode)}</dd></div>
      </dl>

      <ul className="divide-y divide-sofra-line/70">
        {verified.items.map((item) => <li key={item.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-lg font-semibold"><span className="tabular-nums">{item.quantity} ×</span> {item.product_name_snapshot}</p><span className="text-sm tabular-nums text-sofra-muted">{euro(item.line_total_cents)}</span></div>
          {item.options.length > 0 && <p className="mt-1 text-sm leading-5 text-sofra-muted">{item.options.map((option) => option.choice_name_snapshot).join(' · ')}</p>}
          {item.note && <p className="mt-1.5 border-l-2 border-sofra-warning pl-2.5 text-sm leading-5 text-sofra-ink">Note: {item.note}</p>}
        </li>)}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canHandOverNow(verified) && <button className={`${ui.primary} min-h-16 w-full px-8 text-lg sm:w-auto`} disabled={verifiedBusy || loading} onClick={() => void handOver(verified)}>{verifiedBusy ? 'Handing over…' : handoverLabel(verified, euro)}</button>}
        {verified.status !== 'ready' && <p role="status" className="border-l-4 border-sofra-warning bg-sofra-warning-soft px-3 py-2 text-base leading-6 text-sofra-warning">Not ready yet. You can hand it over once the kitchen marks it ready.</p>}
      </div>
    </section>}

    <section className="mt-10" aria-labelledby="queue-heading">
      <SectionHeader
        id="queue-heading"
        title="Ready for pickup"
        actions={<p className="text-sm tabular-nums text-sofra-muted">{orders.length} {orders.length === 1 ? 'order' : 'orders'}</p>}
      />

      {loading && orders.length === 0
        ? <p role="status" className="mt-6 text-base text-sofra-muted">Loading ready orders…</p>
        : orders.length === 0
          ? <EmptyState className="mt-6" title="Nothing ready yet" description="Orders appear here when the kitchen marks them ready." />
          : <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {byDeadline(orders).map((order) => <li key={order.id} className={`${ui.card} border-l-4 border-l-sofra-success`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-3xl leading-none text-sofra-teal"><span className="sr-only">Order </span>#{order.id}</h3>
                <p className="text-lg font-semibold tabular-nums text-sofra-ink">{euro(order.total_cents)}</p>
              </div>
              <p className="mt-2 text-base text-sofra-ink">{order.customer?.name ?? 'Customer'}</p>
              <p className="mt-1 text-sm text-sofra-muted">{itemCount(order.items)} {itemCount(order.items) === 1 ? 'item' : 'items'} · <span className={order.payment?.status === 'paid' ? 'font-semibold text-sofra-success' : 'font-semibold text-sofra-warning'}>{order.payment?.status === 'paid' ? 'Paid' : 'Not paid yet'}</span>{order.pickup_mode === 'scheduled' ? ` · ${pickupLine(order.pickup_mode, order.requested_pickup_at_utc, branch?.timezone, serverNow)}` : ''}</p>
              {picked === order.id && <form id={`ending-${order.id}`} className="mt-4 grid gap-2" noValidate onSubmit={(event) => void handOverByEnding(event, order)}>
                <label htmlFor={`ending-input-${order.id}`} className="text-sm font-semibold text-sofra-ink">Last 4 characters of the code</label>
                <input
                  id={`ending-input-${order.id}`}
                  autoFocus
                  value={endingInput}
                  onChange={(event) => { setEndingInput(event.target.value); setEndingError('') }}
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={6}
                  placeholder="0000"
                  aria-invalid={Boolean(endingError)}
                  aria-describedby={endingError ? `ending-error-${order.id}` : undefined}
                  className={`${ui.input} min-h-14 font-mono text-2xl uppercase tracking-[0.3em]`}
                />
                {endingError && <p id={`ending-error-${order.id}`} role="alert" className="border-l-4 border-sofra-error bg-sofra-error-soft px-3 py-2 text-sm leading-6 text-sofra-error">{endingError}</p>}
                <button type="submit" className={`${ui.primary} min-h-14 w-full`} disabled={busyOrder !== null || loading}>{busyOrder === order.id ? 'Handing over…' : handoverLabel(order, euro)}</button>
              </form>}
              <button type="button" aria-expanded={picked === order.id} aria-controls={`ending-${order.id}`} className={`${ui.secondary} ${picked === order.id ? 'mt-2' : 'mt-4'} w-full`} onClick={() => pick(order.id)}>{picked === order.id ? 'Back' : `Hand over #${order.id}`}</button>
            </li>)}
          </ul>}
    </section>
  </main>
}
