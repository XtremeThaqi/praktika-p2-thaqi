import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Feedback, Field } from '../components/ManagementUI'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Category, type Restaurant } from '../lib/management'

type RestaurantDraft = { name: string; slug: string; business_category_id: string; description: string; contact_email: string; contact_phone: string }
const blank: RestaurantDraft = { name: '', slug: '', business_category_id: '', description: '', contact_email: '', contact_phone: '' }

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

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page) })
      if (filter !== 'all') query.set('status', filter)
      if (search.trim()) query.set('search', search.trim())
      const [list, cats] = await Promise.all([management.restaurants(query), management.categories()])
      setRestaurants(list.data); setLastPage(list.meta.last_page); setCategories(cats)
    } catch (cause) { setError(errorMessage(cause)) }
    finally { setLoading(false) }
  }, [page, filter, search])

  useEffect(() => {
    if (!user?.is_platform_admin) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [user, load])
  if (!user?.is_platform_admin) return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14"><h1 className="text-3xl font-bold">Restaurant administration</h1><p className="mt-3 text-stone-700">You do not have access to this area.</p></main>

  function selectRestaurant(id: number) {
    setError(''); setSuccess(''); setBusy(true)
    void management.restaurant(id).then((restaurant) => { setSelected(restaurant); setCreate(false); setBranchForm(false); setDraft({ name: restaurant.name, slug: restaurant.slug, business_category_id: String(restaurant.business_category_id), description: restaurant.description || '', contact_email: restaurant.contact_email || '', contact_phone: restaurant.contact_phone || '' }) }).catch((cause) => setError(errorMessage(cause))).finally(() => setBusy(false))
  }

  async function saveRestaurant(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    const body = { ...draft, business_category_id: Number(draft.business_category_id), description: draft.description || null, contact_email: draft.contact_email || null, contact_phone: draft.contact_phone || null }
    try {
      const restaurant = create ? await management.createRestaurant(body) : await management.updateRestaurant(selected!.id, body)
      setSuccess(create ? 'Restaurant created and awaiting approval.' : 'Restaurant profile saved.')
      setCreate(false); await load()
      setSelected(await management.restaurant(restaurant.id))
    } catch (cause) { setError(errorMessage(cause)) }
    finally { setBusy(false) }
  }

  async function action(kind: 'approve' | 'reject' | 'suspend' | 'reactivate') {
    if (!selected) return
    let reason: string | undefined
    if (kind === 'reject' || kind === 'suspend') {
      const answer = window.prompt(`Reason to ${kind} ${selected.name}:`)
      if (answer === null) return
      reason = answer.trim()
    } else if (!window.confirm(`${kind === 'approve' ? 'Approve' : 'Reactivate'} ${selected.name}?`)) return
    setBusy(true); setError(''); setSuccess('')
    try { const updated = await management.restaurantAction(selected.id, kind, reason); setSelected(updated); setSuccess(`Restaurant ${kind === 'approve' ? 'approved' : kind === 'reject' ? 'rejected' : kind === 'suspend' ? 'suspended' : 'reactivated'}.`); await load() }
    catch (cause) { setError(errorMessage(cause)) }
    finally { setBusy(false) }
  }

  async function addBranch(event: FormEvent) {
    event.preventDefault(); if (!selected) return
    setBusy(true); setError(''); setSuccess('')
    try { await management.createBranch(selected.id, branchDraft); setSuccess('Branch created.'); setBranchForm(false); setBranchDraft({ name: '', slug: '', address_line_1: '', city: '' }); setSelected(await management.restaurant(selected.id)); await load() }
    catch (cause) { setError(errorMessage(cause)) }
    finally { setBusy(false) }
  }

  return <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-sm font-semibold text-orange-800">Sofra management</p><h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Restaurants</h1><p className="mt-2 text-stone-700">Review restaurant profiles and manage their approval.</p></div><button className={ui.primary} onClick={() => { setCreate(true); setSelected(null); setDraft(blank); setError(''); setSuccess('') }}>Add restaurant</button></div>
    <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className={ui.card} aria-label="Restaurant list"><div className="grid gap-3 sm:grid-cols-2"><Field label="Search"><input className={ui.input} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Name or slug" /></Field><Field label="Status"><select className={ui.input} value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1) }}><option value="all">All statuses</option>{['pending', 'approved', 'rejected', 'suspended'].map((status) => <option key={status} value={status}>{status}</option>)}</select></Field></div>
        {loading ? <p role="status" className="py-10 text-stone-600">Loading restaurants…</p> : error && restaurants.length === 0 ? <div className="py-8"><Feedback error={error} /><button className={`${ui.secondary} mt-4`} onClick={() => void load()}>Retry</button></div> : restaurants.length === 0 ? <p className="py-10 text-stone-600">No restaurants match these filters.</p> : <ul className="mt-5 divide-y divide-stone-200">{restaurants.map((restaurant) => <li key={restaurant.id}><button className={`w-full py-4 text-left hover:text-orange-800 ${selected?.id === restaurant.id ? 'text-orange-800' : ''}`} onClick={() => selectRestaurant(restaurant.id)}><span className="flex items-center justify-between gap-3"><span className="font-semibold">{restaurant.name}</span><span className="text-sm capitalize text-stone-600">{restaurant.status}</span></span><span className="mt-1 block text-sm text-stone-600">{restaurant.category?.name || 'Uncategorized'} · {restaurant.branches_count} branches</span></button></li>)}</ul>}
        <div className="mt-4 flex items-center justify-between text-sm tabular-nums text-stone-600"><button className={ui.secondary} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(lastPage, 1)}</span><button className={ui.secondary} disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>Next</button></div>
      </section>
      <section className={ui.card} aria-label="Restaurant details"><Feedback error={error} success={success} />{busy && <p role="status" className="mt-3 text-sm text-stone-600">Saving changes…</p>}
        {!create && !selected ? <p className="py-10 text-stone-600">Select a restaurant to inspect its profile and branches.</p> : <><div className="mt-4 flex items-center justify-between gap-3"><h2 className="text-2xl font-bold">{create ? 'New restaurant' : selected?.name}</h2>{selected && <span className="text-sm capitalize text-stone-600">{selected.status}</span>}</div>
          <form onSubmit={(event) => void saveRestaurant(event)} className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Restaurant name"><input required minLength={2} maxLength={160} className={ui.input} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field><Field label="Slug"><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} /></Field><Field label="Business category"><select required className={ui.input} value={draft.business_category_id} onChange={(event) => setDraft({ ...draft, business_category_id: event.target.value })}><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field><Field label="Contact email"><input type="email" className={ui.input} value={draft.contact_email} onChange={(event) => setDraft({ ...draft, contact_email: event.target.value })} /></Field><Field label="Contact phone"><input type="tel" className={ui.input} value={draft.contact_phone} onChange={(event) => setDraft({ ...draft, contact_phone: event.target.value })} /></Field><div className="sm:col-span-2"><Field label="Description"><textarea className={ui.input} rows={3} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></Field></div><div className="sm:col-span-2"><button disabled={busy} className={ui.primary}>{create ? 'Create restaurant' : 'Save profile'}</button></div></form>
          {selected && <><div className="mt-8 border-t border-stone-200 pt-6"><h3 className="text-lg font-bold">Approval</h3><p className="mt-1 text-sm text-stone-600">{selected.approved_at ? `First approved ${new Date(selected.approved_at).toLocaleDateString()}` : 'This restaurant has not been approved.'}</p><div className="mt-4 flex flex-wrap gap-2">{selected.status === 'pending' && <><button disabled={busy} className={ui.primary} onClick={() => void action('approve')}>Approve</button><button disabled={busy} className={ui.danger} onClick={() => void action('reject')}>Reject</button></>}{selected.status === 'approved' && <button disabled={busy} className={ui.danger} onClick={() => void action('suspend')}>Suspend restaurant</button>}{selected.status === 'suspended' && <button disabled={busy} className={ui.primary} onClick={() => void action('reactivate')}>Reactivate</button>}</div></div>
            <div className="mt-8 border-t border-stone-200 pt-6"><div className="flex items-center justify-between gap-3"><h3 className="text-lg font-bold">Branches</h3><button className={ui.secondary} onClick={() => setBranchForm(!branchForm)}>{branchForm ? 'Cancel' : 'Add branch'}</button></div>{selected.branches?.length ? <ul className="mt-3 divide-y divide-stone-200">{selected.branches.map((branch) => <li key={branch.id} id={`branch-${branch.id}`} className="flex items-center justify-between gap-3 py-3"><span><span className="font-semibold">{branch.name}</span><span className="block text-sm text-stone-600">{branch.city} · {branch.status}</span></span><Link className="font-semibold text-orange-800 underline" to={`/manage/branches/${branch.id}`}>Manage</Link></li>)}</ul> : <p className="mt-3 text-stone-600">No branches yet.</p>}
              {branchForm && <form onSubmit={(event) => void addBranch(event)} className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Branch name"><input required className={ui.input} value={branchDraft.name} onChange={(event) => setBranchDraft({ ...branchDraft, name: event.target.value })} /></Field><Field label="Slug"><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} value={branchDraft.slug} onChange={(event) => setBranchDraft({ ...branchDraft, slug: event.target.value })} /></Field><Field label="Address"><input required className={ui.input} value={branchDraft.address_line_1} onChange={(event) => setBranchDraft({ ...branchDraft, address_line_1: event.target.value })} /></Field><Field label="City"><input required className={ui.input} value={branchDraft.city} onChange={(event) => setBranchDraft({ ...branchDraft, city: event.target.value })} /></Field><div className="sm:col-span-2"><button disabled={busy} className={ui.primary}>Create branch</button></div></form>}
            </div></>}
        </>}
      </section>
    </div>
  </main>
}
