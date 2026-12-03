import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ApiError, customerOrders, staffBranches, type CustomerOrderDetail, type StaffBranch } from '../lib/api'
import { customerStatusLabel, formatCustomerDateTime, groupCustomerOrders, itemsSummary, pickupChoiceLabel } from '../lib/customer-display'
import { orderStatusAccent } from '../lib/status-tone'
import { euro } from '../lib/public-menu'

export function AccountPage() {
  const { user, sessionExpired, updateProfile } = useAuth()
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
  const staff = Boolean(user?.is_platform_admin || user?.memberships.length)
  const orderGroups = groupCustomerOrders(orders)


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
    if (trimmed.length < 2 || trimmed.length > 160) { setProfileError('Use a display name between 2 and 160 characters.'); setProfileSuccess(''); return }
    setSavingProfile(true); setProfileError(''); setProfileSuccess('')
    try { const profile = await updateProfile(trimmed); setName(profile.name); setProfileSuccess('Your display name was saved.') }
    catch (cause: unknown) {
      if (cause instanceof ApiError && cause.status === 401) { sessionExpired(); return }
      setProfileError(cause instanceof ApiError ? cause.fields.name?.[0] || cause.message : cause instanceof Error ? cause.message : 'Could not save your profile.')
    } finally { setSavingProfile(false) }
  }

  return <main className="sofra-container flex-1 py-12 sm:py-20">
    <p className="sofra-eyebrow text-sofra-burgundy">Your account</p>
    <h1 className="mt-2 font-display text-4xl leading-tight text-sofra-teal sm:text-5xl">Hello, {user?.name}</h1>
    <p className="mt-3 text-sofra-muted">Manage your Sofra identity and authorized workspaces.</p>
    <section className="mt-8 max-w-2xl rounded-sofra border border-sofra-line bg-sofra-paper p-6 sm:p-8" aria-labelledby="profile-heading">
      <h2 id="profile-heading" className="font-display text-2xl text-sofra-teal">Profile details</h2>
      <p className="mt-2 text-sm text-sofra-muted">Your name appears in your account and navigation. Email changes require a separate verification flow.</p>
      <form className="mt-6 grid gap-5" noValidate onSubmit={(event) => void saveName(event)}>
        <div><label htmlFor="profile-name" className="block text-sm font-semibold text-sofra-ink">Display name</label><input id="profile-name" value={name} onChange={(event) => { setName(event.target.value); setProfileError(''); setProfileSuccess('') }} minLength={2} maxLength={160} required className="mt-2 w-full rounded-sofra border border-sofra-line bg-sofra-paper px-4 py-3 text-sofra-ink outline-none transition focus:border-sofra-teal focus:ring-2 focus:ring-sofra-teal/20 disabled:bg-sofra-sand/50" aria-invalid={Boolean(profileError)} aria-describedby={profileError ? 'profile-name-error' : undefined} disabled={savingProfile} />{profileError && <p id="profile-name-error" role="alert" className="mt-2 text-sm text-sofra-error">{profileError}</p>}</div>
        <div><label htmlFor="profile-email" className="block text-sm font-semibold text-sofra-ink">Email address</label><input id="profile-email" value={user?.email ?? ''} readOnly aria-describedby="profile-email-help" className="mt-2 w-full rounded-sofra border border-sofra-line bg-sofra-paper px-4 py-3 text-sofra-muted" /><p id="profile-email-help" className="mt-2 text-xs text-sofra-muted">Read-only until email verification is available.</p></div>
        <div className="flex flex-wrap items-center gap-4"><button type="submit" disabled={savingProfile || name.trim() === user?.name} className="rounded-sofra bg-sofra-burgundy px-5 py-3 font-semibold text-sofra-ivory hover:bg-sofra-burgundy-deep disabled:cursor-not-allowed disabled:opacity-60">{savingProfile ? 'Saving…' : 'Save name'}</button>{profileSuccess && <p role="status" className="text-sm font-semibold text-sofra-teal">{profileSuccess}</p>}</div>
      </form>
    </section>
    <section id="orders" className="mt-10 scroll-mt-24" aria-labelledby="orders-heading" aria-busy={ordersStatus === 'loading'}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-sofra-line pb-4">
        <div>
          <p className="sofra-eyebrow text-sofra-burgundy">Order history</p>
          <h2 id="orders-heading" className="mt-2 font-display text-3xl text-sofra-teal">Your orders</h2>
          <p className="mt-2 text-sm text-sofra-muted">Open an order to follow its live status and confirmed pickup time.</p>
        </div>
        {ordersStatus === 'ready' && orders.length > 0 && <span className="text-xs tabular-nums text-sofra-muted">{orders.length} {orders.length === 1 ? 'order' : 'orders'}</span>}
      </div>
      {ordersStatus === 'loading' && <p role="status" className="mt-5 text-sofra-muted">Loading your orders…</p>}
      {ordersStatus === 'error' && <div role="alert" className="mt-5 rounded-sofra border border-sofra-error/25 bg-sofra-error/10 p-5 text-sofra-error"><p>{ordersError}</p><button type="button" onClick={retryOrders} className="mt-3 font-semibold underline underline-offset-4">Try again</button></div>}
      {ordersStatus === 'ready' && orders.length === 0 && <div className="mt-5 rounded-sofra border border-dashed border-sofra-line bg-sofra-paper p-6"><p className="text-sofra-muted">No orders yet. Browse a menu when you’re ready to start.</p><Link to="/menu" className="mt-3 inline-block font-semibold text-sofra-burgundy underline underline-offset-4">Browse menus</Link></div>}
      {ordersStatus === 'ready' && orders.length > 0 && <div className="mt-6 space-y-8">
        {orderGroups.map((group) => <section key={group.key} aria-labelledby={`orders-${group.key}`}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 id={`orders-${group.key}`} className="sofra-eyebrow text-sofra-muted">{group.label}</h3>
            <span className="text-xs tabular-nums text-sofra-muted">{group.orders.length}</span>
          </div>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {group.orders.map((order) => {
              const summary = itemsSummary(order.items)
              const badge = order.status === 'ready'
                ? 'border-sofra-success/40 text-sofra-success'
                : order.status === 'accepted' || order.status === 'preparing'
                  ? 'border-sofra-teal/40 text-sofra-teal'
                  : order.status === 'pending'
                    ? 'border-sofra-warning/40 text-sofra-warning'
                    : order.status === 'completed'
                      ? 'border-sofra-line text-sofra-muted'
                      : 'border-sofra-error/40 text-sofra-error'
              const ready = formatCustomerDateTime(order.estimated_ready_at_utc, order.branch?.timezone)
              return <li key={order.id} className={`border border-l-2 border-sofra-line bg-sofra-paper p-5 ${orderStatusAccent(order.status)}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-xl leading-tight text-sofra-teal">Order #{order.id}</p>
                    <p className="mt-1 text-sm text-sofra-muted">{order.branch?.name ?? 'Sofra pickup'}</p>
                  </div>
                  <span className={`shrink-0 border px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] ${badge}`}>{customerStatusLabel(order.status)}</span>
                </div>
                {summary && <p className="mt-3 line-clamp-2 text-sm leading-6 text-sofra-ink/80">{summary}</p>}
                <dl className="mt-3 space-y-1 text-sm">
                  <div className="flex flex-wrap justify-between gap-2"><dt className="text-sofra-muted">Pickup</dt><dd className="text-right">{pickupChoiceLabel(order.pickup_mode, order.requested_pickup_at_utc, order.branch?.timezone)}</dd></div>
                  {ready && <div className="flex flex-wrap justify-between gap-2"><dt className="text-sofra-muted">Estimated ready</dt><dd className="text-right">{ready}</dd></div>}
                  <div className="flex flex-wrap justify-between gap-2 border-t border-sofra-line pt-2"><dt className="text-sofra-muted">Total</dt><dd className="tabular-nums">{euro(order.total_cents)}</dd></div>
                </dl>
                <Link className="mt-4 inline-block font-semibold text-sofra-burgundy underline underline-offset-4" to={`/orders/${order.id}`}>{group.key === 'active' ? 'Track order' : 'View order'}</Link>
              </li>
            })}
          </ul>
        </section>)}
      </div>}
    </section>
    <div className="mt-7 flex flex-wrap gap-3">
      {user?.is_platform_admin && <Link className="inline-block rounded-sofra bg-sofra-burgundy px-5 py-3 font-semibold text-sofra-ivory hover:bg-sofra-burgundy-deep" to="/admin/restaurants">Manage restaurants</Link>}
      <Link className="inline-block rounded-sofra border border-sofra-line bg-sofra-paper px-5 py-3 font-semibold text-sofra-ink hover:border-sofra-teal/40 hover:text-sofra-burgundy" to="/menu">Browse public menus</Link>
    </div>
    {staff ? <section id="branches" className="mt-12" aria-busy={status === 'loading'}>
      <h2 className="font-display text-2xl text-sofra-teal">Your branches</h2>
      {status === 'loading' && <p role="status" className="mt-5 text-sofra-muted">Loading authorized branches…</p>}
      {status === 'error' && <div role="alert" className="mt-5 rounded-sofra border border-sofra-error/25 bg-sofra-error/10 p-5 text-sofra-error"><p>{error}</p><button type="button" onClick={retryBranches} className="mt-3 font-semibold underline underline-offset-4">Try again</button></div>}
      {status === 'ready' && (branches.length ? <ul className="mt-5 grid gap-4 sm:grid-cols-2">{branches.map((branch) => <li key={branch.id} className="rounded-sofra border border-sofra-line bg-sofra-paper p-5"><p className="font-semibold">{branch.restaurant.name} · {branch.name}</p><p className="mt-1 text-sm text-sofra-muted">{branch.city} · {branch.role}</p>{(branch.role === 'manager' || user?.is_platform_admin) && <div className="mt-3 flex flex-wrap gap-4"><Link className="font-semibold text-sofra-burgundy underline" to={`/manage/branches/${branch.id}`}>Manage branch</Link><Link className="font-semibold text-sofra-burgundy underline" to={`/manage/branches/${branch.id}/menu`}>Manage menu</Link><Link className="font-semibold text-sofra-burgundy underline" to={`/manage/branches/${branch.id}/orders`}>Manage orders</Link></div>}{branch.role === 'kitchen' && <div className="mt-3"><Link className="font-semibold text-sofra-burgundy underline" to={`/kitchen/branches/${branch.id}/orders`}>Open kitchen queue</Link></div>}{branch.role === 'pickup' && <div className="mt-3"><Link className="font-semibold text-sofra-burgundy underline" to={`/pickup/branches/${branch.id}`}>Open pickup station</Link></div>}</li>)}</ul> : <p className="mt-5 text-sofra-muted">No assigned branches yet.</p>)}
    </section> : <section className="mt-12 rounded-sofra border border-sofra-line bg-sofra-sand/40 p-6"><h2 className="text-xl font-semibold">Find something good</h2><p className="mt-2 leading-6 text-sofra-ink/80">Browse published menus from local restaurants and choose a pickup order.</p><div className="mt-4 flex flex-wrap gap-3"><Link className="inline-flex min-h-11 items-center rounded-sofra bg-sofra-burgundy px-4 py-2.5 font-semibold text-sofra-ivory transition hover:bg-sofra-burgundy-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sofra-teal focus-visible:ring-offset-2" to="/menu">Browse menus</Link><Link className="inline-flex min-h-11 items-center rounded-sofra border border-sofra-line bg-sofra-paper/70 px-4 py-2.5 font-semibold text-sofra-teal transition hover:border-sofra-teal/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sofra-teal focus-visible:ring-offset-2" to="/">Back to Sofra</Link></div></section>}
  </main>
}
