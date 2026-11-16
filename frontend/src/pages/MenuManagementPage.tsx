import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useBlocker, useParams } from 'react-router-dom'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { Feedback, Field } from '../components/ManagementUI'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Branch } from '../lib/management'
import { menu, cents, euros, type Category, type Station, type Group, type Product, type Choice, type Assignment } from '../lib/menu'
import { ApiError } from '../lib/api'

type Section = 'products' | 'categories' | 'option-groups' | 'stations'
type Draft = { id?: number; name: string; slug: string; description: string; sort_order: number; is_active: boolean; is_available: boolean; menu_category_id: number; station_id: number | null; price: string; prep_minutes: number; ingredients: string; allergens: string }
const empty: Draft = { name: '', slug: '', description: '', sort_order: 0, is_active: true, is_available: true, menu_category_id: 0, station_id: null, price: '0.00', prep_minutes: 0, ingredients: '', allergens: '' }
const fields = (item: Category | Station | Group | Product, section: Section): Draft => ({ id: item.id, name: item.name, slug: item.slug, description: 'description' in item ? item.description || '' : '', sort_order: item.sort_order, is_active: 'is_active' in item ? item.is_active : true, is_available: 'is_available' in item ? item.is_available : true, menu_category_id: section === 'products' ? (item as Product).menu_category_id : 0, station_id: section === 'products' ? (item as Product).station_id : null, price: section === 'products' ? euros((item as Product).price_cents) : '0.00', prep_minutes: section === 'products' ? (item as Product).prep_minutes : 0, ingredients: section === 'products' ? (item as Product).ingredients || '' : '', allergens: section === 'products' ? (item as Product).allergens || '' : '' })

export function MenuManagementPage() {
  const { branchId } = useParams()
  return <MenuContent key={branchId} id={Number(branchId)} />
}

function MenuContent({ id }: { id: number }) {
  const [branch, setBranch] = useState<Branch | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [stations, setStations] = useState<Station[]>([])
  const [section, setSection] = useState<Section>('products')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [original, setOriginal] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [choiceDraft, setChoiceDraft] = useState<{ id?: number; name: string; slug: string; price: string; is_available: boolean; sort_order: number } | null>(null)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(0)
  const [availability, setAvailability] = useState('all')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [success, setSuccess] = useState('')
  const [pending, setPending] = useState<(() => void) | null>(null)
  const requestId = useRef(0)
  const busyRef = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const dirty = (draft !== null && JSON.stringify(draft) !== original) || choiceDraft !== null || (selectedProduct !== null && JSON.stringify(assignments.map(({ id, min_selections, max_selections, sort_order }) => ({ id, min_selections, max_selections, sort_order }))) !== JSON.stringify(selectedProduct.groups.map(({ id, min_selections, max_selections, sort_order }) => ({ id, min_selections, max_selections, sort_order }))))
  const blocker = useBlocker(dirty)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const refresh = useCallback(async () => {
    const seq = ++requestId.current
    setLoading(true)
    const query = new URLSearchParams({ page: String(page) })
    if (search.trim()) query.set('search', search.trim())
    if (categoryFilter) query.set('category_id', String(categoryFilter))
    if (availability !== 'all') query.set('is_available', availability)
    try {
      const [b, c, p, g, s] = await Promise.all([management.branch(id), menu.all<Category>(id, 'categories'), menu.list<Product>(id, 'products', query.toString()), menu.all<Group>(id, 'option-groups'), menu.all<Station>(id, 'stations')])
      if (seq !== requestId.current) return
      setBranch(b); setCategories(c); setProducts(p.data); setGroups(g); setStations(s); setLastPage(p.meta.last_page); setError('')
    } catch (cause) { if (seq === requestId.current) setError(errorMessage(cause)) }
    finally { if (seq === requestId.current) setLoading(false) }
  }, [id, page, search, categoryFilter, availability])
  useEffect(() => { let alive = true; queueMicrotask(() => { if (alive) void refresh() }); return () => { alive = false } }, [refresh])

  function switchTo(next: () => void) {
    if (saving) return
    if (dirty) setPending(() => next)
    else next()
  }
  function open(sectionName: Section, item?: Category | Station | Group | Product) {
    switchTo(() => {
      setSection(sectionName); setDraft(item ? fields(item, sectionName) : { ...empty, menu_category_id: categories[0]?.id || 0 }); setOriginal(item ? JSON.stringify(fields(item, sectionName)) : JSON.stringify({ ...empty, menu_category_id: categories[0]?.id || 0 })); setSuccess(''); setError(''); setChoiceDraft(null)
      const product = sectionName === 'products' && item ? item as Product : null
      setSelectedProduct(product); setAssignments(product?.groups || [])
    })
  }
  function changeSection(value: Section) { switchTo(() => { setSection(value); setDraft(null); setSelectedProduct(null); setChoiceDraft(null); setError(''); setSuccess('') }) }
  function updateDraft(change: Partial<Draft>) { setDraft((prev) => prev ? { ...prev, ...change } : prev) }

  async function perform(work: () => Promise<void>, message: string) {
    if (busyRef.current) return
    busyRef.current = true; setSaving(true); setError(''); setFieldErrors({}); setSuccess('')
    try { await work(); setSuccess(message); await refresh() }
    catch (cause) { setError(errorMessage(cause)); setFieldErrors(cause instanceof ApiError ? cause.fields : {}) }
    finally { busyRef.current = false; setSaving(false) }
  }

  async function save(event: FormEvent) {
    event.preventDefault(); if (!draft) return
    await perform(async () => {
      const base = { name: draft.name.trim(), slug: draft.slug.trim(), sort_order: draft.sort_order }
      const body = section === 'products' ? { ...base, description: draft.description || null, ingredients: draft.ingredients || null, allergens: draft.allergens || null, menu_category_id: draft.menu_category_id, station_id: draft.station_id, price_cents: cents(draft.price), prep_minutes: draft.prep_minutes, is_available: draft.is_available } : section === 'stations' ? { ...base, is_active: draft.is_active } : { ...base, description: draft.description || null, is_active: draft.is_active }
      const saved = draft.id ? await menu.update<Category | Station | Group | Product>(id, section, draft.id, body) : await menu.create<Category | Station | Group | Product>(id, section, body)
      const updated = fields(saved, section); setDraft(updated); setOriginal(JSON.stringify(updated))
      if (section === 'products') { setSelectedProduct(saved as Product); setAssignments((saved as Product).groups || []) }
    }, draft.id ? 'Changes saved.' : 'Created successfully.')
  }

  async function saveChoice(event: FormEvent) {
    event.preventDefault(); if (!draft?.id || !choiceDraft) return
    await perform(async () => { await menu.choice(id, draft.id!, { name: choiceDraft.name.trim(), slug: choiceDraft.slug.trim(), price_delta_cents: cents(choiceDraft.price, true), sort_order: choiceDraft.sort_order, is_available: choiceDraft.is_available }, choiceDraft.id); setChoiceDraft(null) }, 'Choice saved.')
  }

  async function saveAssignments() {
    if (!selectedProduct) return
    await perform(async () => { const saved = await menu.assignments(id, selectedProduct.id, assignments.map(({ id, min_selections, max_selections, sort_order }) => ({ id, min_selections, max_selections, sort_order }))); setAssignments(saved); setSelectedProduct({ ...selectedProduct, groups: saved }) }, 'Customizations saved.')
  }

  async function upload(file?: File) {
    if (!selectedProduct || !file) return
    await perform(async () => { const saved = await menu.image(id, selectedProduct.id, file); setSelectedProduct(saved); if (fileRef.current) fileRef.current.value = '' }, 'Image saved.')
  }

  if (!Number.isInteger(id) || id < 1) return <main className="mx-auto max-w-6xl p-8">Invalid branch address.</main>
  const rows = section === 'products' ? products : section === 'categories' ? categories : section === 'stations' ? stations : groups
  return <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
    <Link to={`/manage/branches/${id}`} className="text-sm font-semibold text-orange-800 underline">← Branch settings</Link>
    <header className="mt-5"><p className="text-sm font-semibold text-orange-800">{branch?.restaurant.name || 'Sofra management'}</p><h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{branch?.name || 'Branch'} menu</h1><p className="mt-2 text-stone-700">Manage products, choices, and preparation for this branch.</p></header>
    <nav aria-label="Menu management" className="mt-7 flex flex-wrap gap-2">{(['products', 'categories', 'option-groups', 'stations'] as const).map((value) => <button key={value} type="button" aria-current={section === value ? 'page' : undefined} onClick={() => changeSection(value)} className={`${section === value ? ui.primary : ui.secondary} capitalize`}>{value === 'option-groups' ? 'Customizations' : value}</button>)}</nav>
    <div className="mt-6"><Feedback error={error} success={success} />{Object.entries(fieldErrors).length > 0 && <ul className="mt-2 list-disc pl-5 text-sm text-red-800" aria-label="Fields requiring correction">{Object.entries(fieldErrors).map(([field, messages]) => <li key={field}><strong>{field.replaceAll('_', ' ')}:</strong> {messages.join(' ')}</li>)}</ul>}{saving && <p role="status" className="mt-2 text-stone-600">Saving changes…</p>}</div>
    {loading && <p role="status" className="mt-8 text-stone-600">Loading menu…</p>}
    {!loading && !branch && <button className={ui.secondary} onClick={() => void refresh()}>Retry</button>}
    {!loading && branch && <div className="mt-6 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <section className={`${ui.card} min-w-0`} aria-label={`${section} list`}><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold capitalize">{section === 'option-groups' ? 'Customizations' : section}</h2><button className={ui.primary} onClick={() => open(section)}>Add {section === 'products' ? 'product' : section === 'categories' ? 'category' : section === 'stations' ? 'station' : 'group'}</button></div>
        {section === 'products' && <div className="mt-5 grid gap-3 sm:grid-cols-2"><Field label="Search products"><input className={ui.input} value={search} onChange={(e) => { setPage(1); setSearch(e.target.value) }} /></Field><Field label="Category"><select className={ui.input} value={categoryFilter} onChange={(e) => { setPage(1); setCategoryFilter(Number(e.target.value)) }}><option value={0}>All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field><Field label="Availability"><select className={ui.input} value={availability} onChange={(e) => { setPage(1); setAvailability(e.target.value) }}><option value="all">All products</option><option value="1">Available</option><option value="0">Unavailable</option></select></Field></div>}
        {rows.length === 0 ? <p className="py-10 text-stone-600">No {section === 'option-groups' ? 'customization groups' : section} yet.</p> : <ul className="mt-4 divide-y divide-stone-200">{rows.map((item) => <li key={item.id}><button type="button" className="flex w-full min-w-0 items-center gap-3 py-4 text-left hover:text-orange-800" onClick={() => open(section, item)}>{'image_url' in item && (item.image_url ? <img className="h-14 w-14 rounded-xl object-cover" src={item.image_url} alt="" /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xs text-stone-600">No image</span>)}<span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.name}</span><span className="block text-sm text-stone-600">{'price_cents' in item ? `€${euros(item.price_cents)} · ${item.category?.name} · ${item.is_available ? 'Available' : 'Unavailable'}` : 'products_count' in item ? `${item.products_count} products` : 'choices' in item ? `${item.choices.length} choices` : ''}</span></span><span className="text-sm font-semibold text-orange-800">Edit</span></button></li>)}</ul>}
        {section === 'products' && lastPage > 1 && <div className="mt-4 flex items-center gap-3 text-sm tabular-nums"><button disabled={page <= 1} className={ui.secondary} onClick={() => setPage(page - 1)}>Previous</button><span>{page} / {lastPage}</span><button disabled={page >= lastPage} className={ui.secondary} onClick={() => setPage(page + 1)}>Next</button></div>}
      </section>
      <section className={`${ui.card} min-w-0`} aria-label="Editor">{!draft ? <p className="py-10 text-stone-600">Select an item to edit, or add a new one.</p> : <><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">{draft.id ? `Edit ${draft.name}` : `New ${section === 'option-groups' ? 'group' : section === 'categories' ? 'category' : section === 'products' ? 'product' : 'station'}`}</h2><button type="button" className={ui.secondary} onClick={() => switchTo(() => { setDraft(null); setSelectedProduct(null); setChoiceDraft(null) })}>Cancel</button></div>
        <form className="mt-5 space-y-6" onSubmit={(event) => void save(event)}><div className="grid gap-4 sm:grid-cols-2"><Field label="Name" error={fieldErrors.name?.join(' ')}><input required minLength={2} maxLength={160} className={ui.input} value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} /></Field><Field label="Slug" error={fieldErrors.slug?.join(' ')}><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} value={draft.slug} onChange={(e) => updateDraft({ slug: e.target.value })} /></Field><Field label="Sort order"><input required type="number" min={0} max={65535} className={ui.input} value={draft.sort_order} onChange={(e) => updateDraft({ sort_order: Number(e.target.value) })} /></Field>{section !== 'products' && <label className="flex items-center gap-2 self-end text-sm font-semibold"><input type="checkbox" checked={draft.is_active} onChange={(e) => updateDraft({ is_active: e.target.checked })} />Active</label>}</div>
          {section !== 'stations' && <Field label="Description"><textarea className={ui.input} rows={3} maxLength={4000} value={draft.description} onChange={(e) => updateDraft({ description: e.target.value })} /></Field>}
          {section === 'products' && <><div className="grid gap-4 sm:grid-cols-2"><Field label="Category" error={fieldErrors.menu_category_id?.join(' ')}><select required className={ui.input} value={draft.menu_category_id || ''} onChange={(e) => updateDraft({ menu_category_id: Number(e.target.value) })}><option value="">Choose category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}{!c.is_active ? ' (inactive)' : ''}</option>)}</select></Field><Field label="Price (€)" error={fieldErrors.price_cents?.join(' ')}><input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" className={ui.input} value={draft.price} onChange={(e) => updateDraft({ price: e.target.value })} /></Field><Field label="Preparation minutes"><input required type="number" min={0} max={240} className={ui.input} value={draft.prep_minutes} onChange={(e) => updateDraft({ prep_minutes: Number(e.target.value) })} /></Field><Field label="Kitchen station" error={fieldErrors.station_id?.join(' ')}><select className={ui.input} value={draft.station_id || ''} onChange={(e) => updateDraft({ station_id: e.target.value ? Number(e.target.value) : null })}><option value="">No station</option>{stations.map((s) => <option key={s.id} value={s.id}>{s.name}{!s.is_active ? ' (inactive)' : ''}</option>)}</select></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Ingredients"><textarea className={ui.input} rows={3} maxLength={4000} value={draft.ingredients} onChange={(e) => updateDraft({ ingredients: e.target.value })} /></Field><Field label="Declared allergens"><textarea className={ui.input} rows={3} maxLength={4000} value={draft.allergens} onChange={(e) => updateDraft({ allergens: e.target.value })} /></Field></div><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={draft.is_available} onChange={(e) => updateDraft({ is_available: e.target.checked })} />Available for future ordering</label></>}
          <button disabled={saving} className={ui.primary}>{saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create'}</button></form>
        {section === 'products' && selectedProduct && <div className="mt-8 space-y-6 border-t border-stone-200 pt-6"><div><h3 className="font-bold">Product image</h3><p className="mt-1 text-sm text-stone-600">JPEG, PNG or WebP, up to 5 MB.</p>{selectedProduct.image_url && <img className="mt-3 h-32 w-32 rounded-xl object-cover" src={selectedProduct.image_url} alt={selectedProduct.name} />}<input ref={fileRef} aria-label="Upload product image" type="file" accept="image/jpeg,image/png,image/webp" className="mt-3 block w-full text-sm" disabled={saving} onChange={(e) => void upload(e.target.files?.[0])} />{selectedProduct.image_url && <button type="button" disabled={saving} className="mt-3 text-sm font-semibold text-red-800 underline" onClick={() => void perform(async () => setSelectedProduct(await menu.removeImage(id, selectedProduct.id)), 'Image removed.')}>Remove image</button>}</div><div><h3 className="font-bold">Customization groups</h3><p className="mt-1 text-sm text-stone-600">Set the number of distinct choices allowed per product.</p>{assignments.map((a) => <div key={a.id} className="mt-3 grid gap-2 rounded-xl border border-stone-200 p-3 sm:grid-cols-[1fr_5rem_5rem_auto]"><span className="font-semibold">{a.name}</span><Field label="Min"><input type="number" min={0} max={20} className={ui.input} value={a.min_selections} onChange={(e) => setAssignments(assignments.map((row) => row.id === a.id ? { ...row, min_selections: Number(e.target.value) } : row))} /></Field><Field label="Max"><input type="number" min={0} max={20} className={ui.input} value={a.max_selections} onChange={(e) => setAssignments(assignments.map((row) => row.id === a.id ? { ...row, max_selections: Number(e.target.value) } : row))} /></Field><button type="button" className="text-sm font-semibold text-red-800 underline" onClick={() => setAssignments(assignments.filter((row) => row.id !== a.id))}>Remove</button></div>)}<div className="mt-3 flex flex-wrap gap-2"><select aria-label="Add customization group" className={ui.input} defaultValue="" onChange={(e) => { const group = groups.find((g) => g.id === Number(e.target.value)); if (group && !assignments.some((a) => a.id === group.id)) setAssignments([...assignments, { id: group.id, name: group.name, min_selections: 0, max_selections: 1, sort_order: assignments.length }]); e.target.value = '' }}><option value="">Add group…</option>{groups.filter((g) => !assignments.some((a) => a.id === g.id)).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select><button type="button" disabled={saving} className={ui.secondary} onClick={() => void saveAssignments()}>Save groups</button></div></div></div>}
        {section === 'option-groups' && draft.id && <div className="mt-8 border-t border-stone-200 pt-6"><h3 className="font-bold">Choices</h3>{groups.find((g) => g.id === draft.id)?.choices.map((choice: Choice) => <button type="button" key={choice.id} className="mt-2 flex w-full justify-between rounded-xl border border-stone-200 p-3 text-left" onClick={() => setChoiceDraft({ id: choice.id, name: choice.name, slug: choice.slug, price: euros(choice.price_delta_cents), is_available: choice.is_available, sort_order: choice.sort_order })}><span>{choice.name}</span><span className="tabular-nums">{choice.price_delta_cents >= 0 ? '+' : ''}€{euros(choice.price_delta_cents)}</span></button>)}<button type="button" className={`${ui.secondary} mt-3`} onClick={() => setChoiceDraft({ name: '', slug: '', price: '0.00', is_available: true, sort_order: 0 })}>Add choice</button>{choiceDraft && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => void saveChoice(e)}><Field label="Choice name" error={fieldErrors.name?.join(' ')}><input required className={ui.input} value={choiceDraft.name} onChange={(e) => setChoiceDraft({ ...choiceDraft, name: e.target.value })} /></Field><Field label="Slug" error={fieldErrors.slug?.join(' ')}><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={ui.input} value={choiceDraft.slug} onChange={(e) => setChoiceDraft({ ...choiceDraft, slug: e.target.value })} /></Field><Field label="Price change (€)" error={fieldErrors.price_delta_cents?.join(' ')}><input required inputMode="decimal" className={ui.input} value={choiceDraft.price} onChange={(e) => setChoiceDraft({ ...choiceDraft, price: e.target.value })} /></Field><Field label="Sort order"><input type="number" min={0} max={65535} className={ui.input} value={choiceDraft.sort_order} onChange={(e) => setChoiceDraft({ ...choiceDraft, sort_order: Number(e.target.value) })} /></Field><label className="text-sm font-semibold"><input type="checkbox" checked={choiceDraft.is_available} onChange={(e) => setChoiceDraft({ ...choiceDraft, is_available: e.target.checked })} /> Available</label><div className="flex gap-2"><button disabled={saving} className={ui.primary}>Save choice</button><button type="button" className={ui.secondary} onClick={() => setChoiceDraft(null)}>Cancel</button></div></form>}</div>}
      </>}</section>
    </div>}
    {pending && <ManagementActionDialog title="Discard unsaved changes?" description="Your edits in this form have not been saved." confirmLabel="Discard changes" destructive requiresReason={false} onConfirm={async () => { pending(); setPending(null) }} onDismiss={() => setPending(null)} />}
    {blocker.state === 'blocked' && <ManagementActionDialog title="Leave this menu?" description="Your edits in this form have not been saved." confirmLabel="Discard and leave" destructive requiresReason={false} onConfirm={async () => { blocker.proceed() }} onDismiss={() => { if (blocker.state === 'blocked') blocker.reset() }} />}
  </main>
}
