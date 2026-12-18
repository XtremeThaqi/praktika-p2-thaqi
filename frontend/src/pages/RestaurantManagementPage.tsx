import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Feedback, Field } from '../components/ManagementUI'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { DEMO_READ_ONLY_ID, DemoReadOnlyNotice } from '../components/DemoReadOnlyNotice'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { restaurantStatusTone, statusLabel } from '../lib/status-tone'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Category, type Restaurant } from '../lib/management'
import { formatDate } from '../lib/time-format'
import { isDemoSite } from '../lib/demo'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)

type RestaurantDraft = { name: string; slug: string; business_category_id: string; description: string; contact_email: string; contact_phone: string }
const blank: RestaurantDraft = { name: '', slug: '', business_category_id: '', description: '', contact_email: '', contact_phone: '' }
type RestaurantAction = 'approve' | 'reject' | 'suspend' | 'reactivate'
type PendingAction = { id: number; name: string; kind: RestaurantAction }

export function RestaurantManagementPage() {
  const { user } = useAuth()
  const [categories, setCategories] = useState<Category[]>([])
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [selected, setSelected] = useState<Restaurant | null>(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [create, setCreate] = useState(false)
  const [draft, setDraft] = useState<RestaurantDraft>(blank)
  const [branchDraft, setBranchDraft] = useState({ name: '', slug: '', address_line_1: '', city: '' })
  const [branchForm, setBranchForm] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const listRequest = useRef(0)
  const detailRequest = useRef(0)
  useDocumentTitle(pageTitle('Restaurants'))

  const load = useCallback(async () => {
    const request = ++listRequest.current
    setLoading(true)
    try {
      const query = new URLSearchParams({ page: String(page) })
      if (filter !== 'all') query.set('status', filter)
      if (search.trim()) query.set('search', search.trim())
      const [list, cats] = await Promise.all([management.restaurants(query), management.categories()])
      if (request !== listRequest.current) return
      setRestaurants(list.data); setLastPage(list.meta.last_page); setCategories(cats)
    } catch (cause) { if (request === listRequest.current) setError(errorMessage(cause)) }
    finally { if (request === listRequest.current) setLoading(false) }
  }, [page, filter, search])

  useEffect(() => {
    if (!user?.is_platform_admin) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [user, load])
  if (!user?.is_platform_admin) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="Restaurant administration" description="You do not have access to this area." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  function selectRestaurant(id: number) {
    const request = ++detailRequest.current
    setSelected(null); setCreate(false); setPendingAction(null); setBranchForm(false)
    setError(''); setSuccess(''); setBusy(true)
    void management.restaurant(id).then((restaurant) => {
      if (request !== detailRequest.current) return
      setSelected(restaurant)
      setDraft({ name: restaurant.name, slug: restaurant.slug, business_category_id: String(restaurant.business_category_id), description: restaurant.description || '', contact_email: restaurant.contact_email || '', contact_phone: restaurant.contact_phone || '' })
    }).catch((cause) => { if (request === detailRequest.current) setError(errorMessage(cause)) }).finally(() => { if (request === detailRequest.current) setBusy(false) })
  }

  async function saveRestaurant(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    const request = detailRequest.current
    const body = { ...draft, business_category_id: Number(draft.business_category_id), description: draft.description || null, contact_email: draft.contact_email || null, contact_phone: draft.contact_phone || null }
    try {
      const restaurant = create ? await management.createRestaurant(body) : await management.updateRestaurant(selected!.id, body)
      if (request === detailRequest.current) {
        setSuccess(create ? 'Restaurant created and awaiting approval.' : 'Restaurant profile saved.')
        setCreate(false)
        setSelected({ ...restaurant, branches: selected?.branches })
      }
      await load()
      const detail = await management.restaurant(restaurant.id)
      if (request === detailRequest.current) setSelected(detail)
    } catch (cause) { if (request === detailRequest.current) setError(errorMessage(cause)) }
    finally { if (request === detailRequest.current) setBusy(false) }
  }

  async function confirmAction(reason?: string) {
    if (!pendingAction) return
    const { id, kind } = pendingAction
    const request = detailRequest.current
    const updated = await management.restaurantAction(id, kind, reason)
    if (request === detailRequest.current) {
      setSelected({ ...updated, branches: selected?.branches })
      setSuccess(`Restaurant ${kind === 'approve' ? 'approved' : kind === 'reject' ? 'rejected' : kind === 'suspend' ? 'suspended' : 'reactivated'}.`)
    }
    await load()
  }

  async function addBranch(event: FormEvent) {
    event.preventDefault(); if (!selected) return
    const request = detailRequest.current
    const restaurantId = selected.id
    setBusy(true); setError(''); setSuccess('')
    try {
      await management.createBranch(restaurantId, branchDraft)
      if (request === detailRequest.current) { setSuccess('Branch created.'); setBranchForm(false); setBranchDraft({ name: '', slug: '', address_line_1: '', city: '' }) }
      const detail = await management.restaurant(restaurantId)
      if (request === detailRequest.current) setSelected(detail)
      await load()
    } catch (cause) { if (request === detailRequest.current) setError(errorMessage(cause)) }
    finally { if (request === detailRequest.current) setBusy(false) }
  }

  const navItems = [
    { label: 'Overview', to: '/admin/overview' },
    { label: 'Restaurants', to: '/admin/restaurants', active: true },
    { label: 'Restaurant types', to: '/admin/categories' },
    { label: 'Users', to: '/admin/users' },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Administration workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow="Sofra management"
        title="Restaurants"
        description="Review restaurant profiles and manage their approval."
        meta={<><span className="tabular-nums">{restaurants.length} in view</span><span aria-hidden="true">·</span><span>Page {page} of {Math.max(lastPage, 1)}</span></>}
        actions={<button className={ui.primary} disabled={demoSite} onClick={() => { detailRequest.current++; setBusy(false); setPendingAction(null); setCreate(true); setSelected(null); setDraft(blank); setError(''); setSuccess('') }}>Add restaurant</button>}
      />
    </div>
    {demoSite && <DemoReadOnlyNotice>The demo administrator can look at everything but change nothing, because everyone shares this demo.</DemoReadOnlyNotice>}

    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className={ui.card} aria-label="Restaurant list">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Search"><input className={ui.input} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Name or slug" /></Field>
          <Field label="Status"><select className={ui.input} value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1) }}><option value="all">All statuses</option>{['pending', 'approved', 'rejected', 'suspended'].map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></Field>
        </div>
        {loading
          ? <p role="status" className="py-10 text-sm text-sofra-muted">Loading restaurants…</p>
          : error && restaurants.length === 0
            ? <div className="py-8"><Feedback error={error} /><button className={`${ui.secondary} mt-4`} onClick={() => void load()}>Retry</button></div>
            : restaurants.length === 0
              ? <p className="py-10 text-sm text-sofra-muted">No restaurants match these filters.</p>
              : <ul className="mt-5 divide-y divide-sofra-line">{restaurants.map((restaurant) => <li key={restaurant.id}>
                <button className={`w-full py-4 text-left transition-colors duration-200 hover:text-sofra-burgundy ${selected?.id === restaurant.id ? 'text-sofra-burgundy' : ''}`} onClick={() => selectRestaurant(restaurant.id)}>
                  <span className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{restaurant.name}</span>
                    <StatusBadge tone={restaurantStatusTone(restaurant.status)}>{statusLabel(restaurant.status)}</StatusBadge>
                  </span>
                  <span className="mt-1 block text-sm text-sofra-muted">{restaurant.category?.name || 'Uncategorized'} · {restaurant.branches_count} {restaurant.branches_count === 1 ? 'branch' : 'branches'}</span>
                </button>
              </li>)}</ul>}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-sofra-line pt-4 text-sm tabular-nums text-sofra-muted">
          <button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {Math.max(lastPage, 1)}</span>
          <button className={ui.secondary} disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </section>

      <section className={ui.card} aria-label="Restaurant details">
        <Feedback error={error} success={success} />
        {busy && <p role="status" className="mt-3 text-sm text-sofra-muted">{!selected && !create ? 'Loading restaurant…' : 'Saving changes…'}</p>}
        {!create && !selected
          ? <p className="py-10 text-sm text-sofra-muted">Select a restaurant to inspect its profile and branches.</p>
          : <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-2xl leading-tight text-sofra-teal">{create ? 'New restaurant' : selected?.name}</h2>
              {selected && <StatusBadge tone={restaurantStatusTone(selected.status)}>{statusLabel(selected.status)}</StatusBadge>}
            </div>
            <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0">
            <form onSubmit={(event) => void saveRestaurant(event)} className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Restaurant name"><input required minLength={2} maxLength={160} className={ui.input} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
              <Field label="Slug"><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} /></Field>
              <Field label="Business category"><select required className={ui.input} value={draft.business_category_id} onChange={(event) => setDraft({ ...draft, business_category_id: event.target.value })}><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
              <Field label="Contact email"><input type="email" className={ui.input} value={draft.contact_email} onChange={(event) => setDraft({ ...draft, contact_email: event.target.value })} /></Field>
              <Field label="Contact phone"><input type="tel" className={ui.input} value={draft.contact_phone} onChange={(event) => setDraft({ ...draft, contact_phone: event.target.value })} /></Field>
              <div className="sm:col-span-2"><Field label="Description"><textarea className={ui.input} rows={3} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></Field></div>
              <div className="border-t border-sofra-line pt-4 sm:col-span-2"><button disabled={busy} className={ui.primary}>{create ? 'Create restaurant' : 'Save profile'}</button></div>
            </form>

            {selected && <>
              <div className="mt-8 border-t border-sofra-line pt-6">
                <SectionHeader as="h3" title="Approval" description={selected.approved_at ? `First approved ${formatDate(selected.approved_at)}` : 'This restaurant has not been approved.'} />
                <div className="mt-4 flex flex-wrap gap-2">
                  {selected.status === 'pending' && <><button disabled={busy} className={ui.primary} onClick={() => setPendingAction({ id: selected.id, name: selected.name, kind: 'approve' })}>Approve</button><button disabled={busy} className={ui.danger} onClick={() => setPendingAction({ id: selected.id, name: selected.name, kind: 'reject' })}>Reject</button></>}
                  {selected.status === 'approved' && <button disabled={busy} className={ui.danger} onClick={() => setPendingAction({ id: selected.id, name: selected.name, kind: 'suspend' })}>Suspend restaurant</button>}
                  {selected.status === 'suspended' && <button disabled={busy} className={ui.primary} onClick={() => setPendingAction({ id: selected.id, name: selected.name, kind: 'reactivate' })}>Reactivate</button>}
                </div>
              </div>

              <div className="mt-8 border-t border-sofra-line pt-6">
                <SectionHeader as="h3" title="Branches" description="Each branch keeps its own menu, orders and pickup settings." actions={<button className={ui.secondary} onClick={() => setBranchForm(!branchForm)}>{branchForm ? 'Cancel' : 'Add branch'}</button>} />
                {selected.branches?.length
                  ? <ul className="mt-3 divide-y divide-sofra-line">{selected.branches.map((branch) => <li key={branch.id} id={`branch-${branch.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="min-w-0"><span className="font-semibold">{branch.name}</span><span className="block text-sm text-sofra-muted">{branch.city} · {statusLabel(branch.status)}</span></span>
                    <Link className="text-sm font-semibold text-sofra-burgundy underline decoration-1 underline-offset-4" to={`/manage/branches/${branch.id}`}>Manage</Link>
                  </li>)}</ul>
                  : <p className="mt-3 text-sm text-sofra-muted">No branches yet.</p>}
                {branchForm && <form onSubmit={(event) => void addBranch(event)} className="mt-5 grid gap-4 border-t border-sofra-line pt-5 sm:grid-cols-2">
                  <Field label="Branch name"><input required className={ui.input} value={branchDraft.name} onChange={(event) => setBranchDraft({ ...branchDraft, name: event.target.value })} /></Field>
                  <Field label="Slug"><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} value={branchDraft.slug} onChange={(event) => setBranchDraft({ ...branchDraft, slug: event.target.value })} /></Field>
                  <Field label="Address"><input required className={ui.input} value={branchDraft.address_line_1} onChange={(event) => setBranchDraft({ ...branchDraft, address_line_1: event.target.value })} /></Field>
                  <Field label="City"><input required className={ui.input} value={branchDraft.city} onChange={(event) => setBranchDraft({ ...branchDraft, city: event.target.value })} /></Field>
                  <div className="sm:col-span-2"><button disabled={busy} className={ui.primary}>Create branch</button></div>
                </form>}
              </div>
            </>}
            </fieldset>
          </>}
      </section>
    </div>

    {pendingAction && <ManagementActionDialog key={`${pendingAction.id}-${pendingAction.kind}`} title={`${pendingAction.kind[0].toUpperCase()}${pendingAction.kind.slice(1)} ${pendingAction.name}?`} description={{ approve: 'This approves the restaurant for future pickup activity at eligible branches.', reject: 'This rejects the pending restaurant. Include a clear reason for the audit record.', suspend: 'This stops new pickup eligibility at all its branches. Include a clear reason.', reactivate: 'This restores its approved status and retains the original approval record.' }[pendingAction.kind]} confirmLabel={{ approve: 'Approve restaurant', reject: 'Reject restaurant', suspend: 'Suspend restaurant', reactivate: 'Reactivate restaurant' }[pendingAction.kind]} requiresReason={pendingAction.kind === 'reject' || pendingAction.kind === 'suspend'} destructive={pendingAction.kind === 'reject' || pendingAction.kind === 'suspend'} onConfirm={confirmAction} onDismiss={() => setPendingAction(null)} />}
  </main>
}
