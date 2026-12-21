import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ApiError, customerOrders, staffBranches, type CustomerOrderDetail, type StaffBranch } from '../lib/api'
import { accountSummary, customerStatusLabel, pickupInstructionsFor, formatCustomerDateTime, formatCustomerTimeOrDate, groupCustomerOrders, itemsSummary, orderCardTitle, ORDER_STEPS, orderStepIndex, pickupChoiceLabel, staffRoleLabel } from '../lib/customer-display'
import { euro } from '../lib/public-menu'
import { PlateIllustration } from '../components/ProductMedia'
import { buttonStyles } from '../components/ui/buttonStyles'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

const PAST_PREVIEW = 5
const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function CheckIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return <svg viewBox="0 0 16 16" aria-hidden="true" className={className} {...stroke}><path d="m3.5 8.5 3 3 6-7" /></svg>
}


/** The one thing a customer must act on: an order waiting at the counter. */
function ReadyOrderCard({ order }: { order: CustomerOrderDetail }) {
  const summary = itemsSummary(order.items, 3)
  const { title, place } = orderCardTitle(order)
  const paid = order.payment?.status === 'paid'
  const instructions = pickupInstructionsFor(order.branch?.pickup_instructions, order.payment?.status)
  return <article aria-labelledby={`ready-${order.id}`} className="rounded-sofra-lg bg-sofra-teal p-6 text-sofra-on-teal shadow-sofra-lg sm:p-8">
    <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between md:gap-10">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-sofra-saffron px-3 py-1 text-sm font-semibold text-sofra-teal-deep"><CheckIcon />{customerStatusLabel('ready')}</p>
        <h2 id={`ready-${order.id}`} className="mt-4 font-display text-3xl leading-tight sm:text-4xl">Your order is ready</h2>
        <p className="mt-2 text-sofra-on-teal-muted"><span className="font-semibold text-sofra-on-teal">{title}</span>{place && ` · ${place}`}</p>
        {summary && <p className="mt-3 leading-7">{summary}</p>}
        {instructions && <p className="mt-4 max-w-prose rounded-sofra bg-sofra-teal-deep p-3.5 text-sm leading-6"><span className="font-semibold">At the restaurant: </span>{instructions}</p>}
      </div>
      <div className="shrink-0 border-t border-sofra-on-teal/20 pt-5 md:border-0 md:pt-0 md:text-right">
        <p className="text-sm text-sofra-on-teal-muted">{paid ? 'Paid' : 'Pay at the counter'}</p>
        <p className="text-3xl font-semibold tabular-nums">{euro(order.total_cents)}</p>
        <Link to={`/orders/${order.id}`} className={buttonStyles({ variant: 'primary', size: 'lg', className: 'mt-4 w-full md:w-auto' })}>Show pickup code</Link>
      </div>
    </div>
  </article>
}

/** Placed → Accepted → Preparing → Ready, as four segments with labels. */
function StepTracker({ status }: { status: string }) {
  const current = orderStepIndex(status)
  return <ol className="grid grid-cols-4 gap-1.5" aria-label={`Progress: ${ORDER_STEPS[current] ?? customerStatusLabel(status)}, step ${current + 1} of ${ORDER_STEPS.length}`}>
    {ORDER_STEPS.map((step, index) => <li key={step} aria-hidden="true">
      <span className={`block h-1.5 rounded-full ${index <= current ? 'bg-sofra-teal' : 'bg-sofra-sand'}`} />
      <span className={`mt-1.5 block truncate text-xs ${index === current ? 'font-semibold text-sofra-teal' : index < current ? 'text-sofra-ink' : 'text-sofra-muted'}`}>{step}</span>
    </li>)}
  </ol>
}

function nextStepLine(order: CustomerOrderDetail): string {
  const ready = formatCustomerTimeOrDate(order.estimated_ready_at_utc, order.branch?.timezone)
  if (order.status === 'pending') return 'Waiting for the restaurant to accept it.'
  if (ready) return `Ready around ${ready}`
  return order.status === 'preparing' ? 'The kitchen is preparing it.' : 'The restaurant accepted it.'
}

function ActiveOrderCard({ order }: { order: CustomerOrderDetail }) {
  const summary = itemsSummary(order.items)
  const { title, place } = orderCardTitle(order)
  return <li className="rounded-sofra border border-sofra-line bg-sofra-field p-5 shadow-sofra-sm">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h3 className="font-display text-xl leading-tight text-sofra-teal">{title}</h3>
        {place && <p className="mt-0.5 text-sm text-sofra-muted">{place}</p>}
      </div>
      <p className="shrink-0 text-lg font-semibold tabular-nums text-sofra-ink">{euro(order.total_cents)}</p>
    </div>
    <div className="mt-4"><StepTracker status={order.status} /></div>
    <p className="mt-4 font-semibold text-sofra-ink">{nextStepLine(order)}</p>
    {summary && <p className="mt-1 line-clamp-2 text-sm leading-6 text-sofra-muted">{summary}</p>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-sofra-line pt-4">
      <p className="text-sm text-sofra-muted">Pickup: <span className="text-sofra-ink">{pickupChoiceLabel(order.pickup_mode, order.requested_pickup_at_utc, order.branch?.timezone)}</span></p>
      <Link to={`/orders/${order.id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Track order</Link>
    </div>
  </li>
}

function PastOrderRow({ order }: { order: CustomerOrderDetail }) {
  const summary = itemsSummary(order.items)
  const placed = formatCustomerDateTime(order.created_at, order.branch?.timezone)
  const stopped = order.status === 'cancelled' || order.status === 'rejected'
  const { title, place } = orderCardTitle(order)
  return <li>
    <Link to={`/orders/${order.id}`} className="group flex items-start gap-4 px-4 py-4 transition-colors duration-200 hover:bg-sofra-ivory sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-sofra-ink group-hover:underline group-hover:underline-offset-4">{title}</p>
        {summary && <p className="mt-0.5 line-clamp-2 text-sm text-sofra-muted">{summary}</p>}
        {(placed || place) && <p className="mt-0.5 text-xs leading-5 text-sofra-muted">{[placed, place].filter(Boolean).join(' · ').replace(/Order #/g, 'Order\u00a0#')}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className={`tabular-nums ${stopped ? 'text-sofra-muted line-through decoration-sofra-muted/60' : 'text-sofra-ink'}`}>{euro(order.total_cents)}</p>
        <p className={`mt-0.5 inline-flex items-center gap-1 text-sm ${stopped ? 'text-sofra-error' : 'text-sofra-success'}`}>
          {stopped
            ? <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" {...stroke}><circle cx="8" cy="8" r="6" /><path d="M5.5 10.5l5-5" /></svg>
            : <CheckIcon className="h-3.5 w-3.5" />}
          {customerStatusLabel(order.status)}
        </p>
      </div>
    </Link>
  </li>
}

function Section({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id}>
    <div className="flex items-baseline gap-2.5">
      <h2 id={id} className="font-display text-2xl text-sofra-teal">{title}</h2>
      {aside}
    </div>
    <div className="mt-4">{children}</div>
  </section>
}

function OrdersSkeleton() {
  return <div role="status" className="space-y-3">
    <span className="sr-only">Loading your orders...</span>
    {[0, 1].map((key) => <div key={key} aria-hidden="true" className="rounded-sofra border border-sofra-line bg-sofra-field p-5">
      <div className="h-5 w-32 rounded bg-sofra-sand motion-safe:animate-pulse" />
      <div className="mt-4 h-1.5 w-full rounded-full bg-sofra-sand motion-safe:animate-pulse" />
      <div className="mt-4 h-4 w-2/3 rounded bg-sofra-sand/70 motion-safe:animate-pulse" />
    </div>)}
  </div>
}

export function AccountPage() {
  const { user, sessionExpired, updateProfile } = useAuth()
  useDocumentTitle(pageTitle('Your account'))
  const [branches, setBranches] = useState<StaffBranch[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [name, setName] = useState(user?.name ?? '')
  const [profileError, setProfileError] = useState('')
  const [profileSuccess, setProfileSuccess] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [orders, setOrders] = useState<CustomerOrderDetail[]>([])
  const [ordersStatus, setOrdersStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [ordersError, setOrdersError] = useState('')
  const [branchesAttempt, setBranchesAttempt] = useState(0)
  const [ordersAttempt, setOrdersAttempt] = useState(0)
  const [showAllPast, setShowAllPast] = useState(false)
  const staff = Boolean(user?.is_platform_admin || user?.memberships.length)
  const orderGroups = groupCustomerOrders(orders)
  const { hash } = useLocation()

  useEffect(() => {
    if (!staff) return
    let active = true
    staffBranches().then((data) => { if (active) { setBranches(data); setStatus('ready') } }).catch((cause: unknown) => {
      if (!active) return
      if (cause instanceof ApiError && cause.status === 401) { sessionExpired(); return }
      setError(cause instanceof Error ? cause.message : 'Could not load branches.')
      setStatus('error')
    })
    return () => { active = false }
  }, [staff, sessionExpired, branchesAttempt])

  useEffect(() => {
    let active = true
    customerOrders().then((data) => {
      if (!active) return
      setOrders(data)
      setOrdersStatus('ready')
    }).catch((cause: unknown) => {
      if (!active) return
      if (cause instanceof ApiError && cause.status === 401) { sessionExpired(); return }
      setOrdersError(cause instanceof Error ? cause.message : 'Could not load your orders.')
      setOrdersStatus('error')
    })
    return () => { active = false }
  }, [sessionExpired, ordersAttempt])

  // A link to #orders or #branches arrives before this page and its orders have
  // loaded, so ScrollRestoration finds nothing to scroll to. Follow the hash once
  // the orders, which sit above #branches, are in place.
  useEffect(() => {
    if (ordersStatus === 'loading' || !hash) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [ordersStatus, hash])

  function retryBranches() {
    setStatus('loading')
    setError('')
    setBranchesAttempt((value) => value + 1)
  }

  function retryOrders() {
    setOrdersStatus('loading')
    setOrdersError('')
    setOrdersAttempt((value) => value + 1)
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingProfile) return
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 160) { setProfileError('Use a name between 2 and 160 characters.'); setProfileSuccess(''); return }
    setSavingProfile(true); setProfileError(''); setProfileSuccess('')
    try { const profile = await updateProfile(trimmed); setName(profile.name); setProfileSuccess('Saved.') }
    catch (cause: unknown) {
      if (cause instanceof ApiError && cause.status === 401) { sessionExpired(); return }
      setProfileError(cause instanceof ApiError ? cause.fields.name?.[0] || cause.message : cause instanceof Error ? cause.message : 'Could not save your name.')
    } finally { setSavingProfile(false) }
  }

  const active = orderGroups.find((group) => group.key === 'active')?.orders ?? []
  const readyOrders = active.filter((order) => order.status === 'ready')
  const inProgress = active.filter((order) => order.status !== 'ready')
  const past = orderGroups.find((group) => group.key === 'previous')?.orders ?? []
  const visiblePast = showAllPast ? past : past.slice(0, PAST_PREVIEW)
  const firstName = user?.name.trim().split(/\s+/)[0] ?? ''

  return <main className="sofra-container flex-1 py-10 sm:py-14">
    <header>
      <h1 className="font-display text-4xl leading-tight text-sofra-teal sm:text-5xl">Hello, {firstName}</h1>
      <p className="mt-2 text-lg text-sofra-muted" aria-live="polite">{ordersStatus === 'ready' ? accountSummary(orders) : ordersStatus === 'loading' ? 'Checking your orders...' : 'Your orders couldn’t be loaded.'}</p>
    </header>

    {readyOrders.length > 0 && <div className="mt-8 space-y-4">{readyOrders.map((order) => <ReadyOrderCard key={order.id} order={order} />)}</div>}

    <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
      <div id="orders" className="min-w-0 scroll-mt-24 space-y-12" aria-busy={ordersStatus === 'loading'}>
        {ordersStatus === 'loading' && <OrdersSkeleton />}

        {ordersStatus === 'error' && <div role="alert" className="rounded-sofra border border-sofra-error/30 bg-sofra-error-soft p-5 text-sm leading-6">
          <p className="font-semibold text-sofra-error">Your orders couldn’t be loaded</p>
          <p className="mt-1 text-sofra-ink">{ordersError}</p>
          <button type="button" onClick={retryOrders} className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-3' })}>Try again</button>
        </div>}

        {ordersStatus === 'ready' && orders.length === 0 && <div className="flex flex-col items-center rounded-sofra-lg border border-sofra-line bg-sofra-field px-6 py-10 text-center shadow-sofra-sm sm:py-14">
          <div className="flex h-28 w-40 items-center justify-center rounded-sofra-lg bg-sofra-sand"><PlateIllustration className="h-20 w-32" /></div>
          <h2 className="mt-6 font-display text-2xl text-sofra-teal">No orders yet</h2>
          <p className="mt-2 max-w-sm leading-7 text-sofra-muted">When you order, you can follow it here from the moment the restaurant accepts it until it’s ready to collect.</p>
          <Link to="/menu" className={buttonStyles({ variant: 'primary', className: 'mt-6' })}>Find a restaurant</Link>
        </div>}

        {ordersStatus === 'ready' && inProgress.length > 0 && <Section id="in-progress-heading" title="In progress">
          <ul className="grid gap-4 xl:grid-cols-2">{inProgress.map((order) => <ActiveOrderCard key={order.id} order={order} />)}</ul>
        </Section>}

        {ordersStatus === 'ready' && past.length > 0 && <Section id="past-heading" title="Past orders" aside={<span className="text-sm tabular-nums text-sofra-muted">{past.length} {past.length === 1 ? 'order' : 'orders'}</span>}>
          <ul className="divide-y divide-sofra-line overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field">{visiblePast.map((order) => <PastOrderRow key={order.id} order={order} />)}</ul>
          {past.length > PAST_PREVIEW && <button type="button" onClick={() => setShowAllPast((value) => !value)} aria-expanded={showAllPast} className={buttonStyles({ variant: 'text', size: 'sm', className: 'mt-3' })}>{showAllPast ? 'Show fewer' : `Show all ${past.length} past orders`}</button>}
        </Section>}

        {ordersStatus === 'ready' && orders.length > 0 && active.length === 0 && <p className="text-sofra-muted">Hungry again? <Link to="/menu" className="font-semibold text-sofra-teal underline underline-offset-4 hover:text-sofra-paprika-text">Find a restaurant</Link></p>}
      </div>

      <aside aria-labelledby="profile-heading" className="lg:pt-1">
        <div className="rounded-sofra-lg border border-sofra-line bg-sofra-ivory p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 id="profile-heading" className="font-display text-xl text-sofra-teal">Account details</h2>
          <form className="mt-5 space-y-5" noValidate onSubmit={(event) => void saveName(event)}>
            <div>
              <label htmlFor="profile-name" className="block text-sm font-semibold text-sofra-ink">Name</label>
              <input id="profile-name" value={name} onChange={(event) => { setName(event.target.value); setProfileError(''); setProfileSuccess('') }} minLength={2} maxLength={160} required className="sofra-field mt-2 disabled:bg-sofra-sand/50" aria-invalid={Boolean(profileError)} aria-describedby={profileError ? 'profile-name-error' : 'profile-name-help'} disabled={savingProfile} />
              {profileError ? <p id="profile-name-error" role="alert" className="mt-2 text-sm text-sofra-error">{profileError}</p> : <p id="profile-name-help" className="mt-2 text-xs leading-5 text-sofra-muted">Restaurants see this name on your orders.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={savingProfile || name.trim() === user?.name} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>{savingProfile ? 'Saving...' : 'Save name'}</button>
              {profileSuccess && <p role="status" className="inline-flex items-center gap-1 text-sm font-semibold text-sofra-success"><CheckIcon />{profileSuccess}</p>}
            </div>
          </form>
          <div className="mt-6 border-t border-sofra-line pt-5">
            <p id="profile-email-label" className="text-sm font-semibold text-sofra-ink">Email</p>
            <p aria-labelledby="profile-email-label" aria-describedby="profile-email-help" className="mt-2 flex items-center gap-2 rounded-sofra border border-dashed border-sofra-line-strong px-3 py-2.5 text-sofra-ink">
              <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4 shrink-0 text-sofra-muted" {...stroke} strokeWidth={1.5}><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
              <span className="min-w-0 wrap-anywhere">{user?.email}</span>
            </p>
            <p id="profile-email-help" className="mt-2 text-xs leading-5 text-sofra-muted">You sign in with this email. It can’t be changed here.</p>
          </div>
        </div>
      </aside>
    </div>

    {staff && <section id="branches" className="mt-14 scroll-mt-24 border-t border-sofra-line pt-10" aria-labelledby="branches-heading" aria-busy={status === 'loading'}>
      <h2 id="branches-heading" className="font-display text-2xl text-sofra-teal">Your branches</h2>
      <p className="mt-1 text-sm text-sofra-muted">Branches you work at.</p>
      {user?.is_platform_admin && <Link className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-4 mr-3' })} to="/admin/overview">Platform overview</Link>}
      {user?.is_platform_admin && <Link className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-4' })} to="/admin/restaurants">Manage restaurants</Link>}
      {user?.is_platform_admin && <Link className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-4 ml-3' })} to="/admin/categories">Restaurant types</Link>}
      {user?.is_platform_admin && <Link className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-4 ml-3' })} to="/admin/users">User accounts</Link>}
      {status === 'loading' && <p role="status" className="mt-5 text-sofra-muted">Loading your branches...</p>}
      {status === 'error' && <div role="alert" className="mt-5 rounded-sofra border border-sofra-error/30 bg-sofra-error-soft p-5 text-sm"><p className="text-sofra-error">{error}</p><button type="button" onClick={retryBranches} className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-3' })}>Try again</button></div>}
      {status === 'ready' && (branches.length ? <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{branches.map((branch) => <li key={branch.id} className="rounded-sofra border border-sofra-line bg-sofra-field p-5">
        <p className="font-semibold text-sofra-ink">{branch.restaurant.name} · {branch.name}</p>
        <p className="mt-1 text-sm text-sofra-muted">{branch.city} · {staffRoleLabel(branch.role)}</p>
        {(branch.role === 'manager' || user?.is_platform_admin) && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm"><Link className="sofra-link" to={`/manage/branches/${branch.id}/overview`}>Overview</Link><Link className="sofra-link" to={`/manage/branches/${branch.id}`}>Manage branch</Link><Link className="sofra-link" to={`/manage/branches/${branch.id}/menu`}>Manage menu</Link><Link className="sofra-link" to={`/manage/branches/${branch.id}/orders`}>Manage orders</Link><Link className="sofra-link" to={`/manage/branches/${branch.id}/staff`}>Manage staff</Link></div>}
        {branch.role === 'kitchen' && <div className="mt-3 text-sm"><Link className="sofra-link" to={`/kitchen/branches/${branch.id}/orders`}>Open kitchen queue</Link></div>}
        {branch.role === 'pickup' && <div className="mt-3 text-sm"><Link className="sofra-link" to={`/pickup/branches/${branch.id}`}>Open pickup station</Link></div>}
      </li>)}</ul> : <p className="mt-5 text-sofra-muted">No branches assigned yet.</p>)}
    </section>}
  </main>
}
