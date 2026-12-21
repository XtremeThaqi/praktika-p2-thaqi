import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useBlocker, useParams } from 'react-router-dom'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { Feedback, Field } from '../components/ManagementUI'
import { ProductMedia } from '../components/ProductMedia'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterBar } from '../components/ui/FilterBar'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Branch } from '../lib/management'
import { menu, cents, euros, type Category, type Station, type Group, type Product, type Choice, type Assignment } from '../lib/menu'
import { signedEuro } from '../lib/money'
import { ApiError } from '../lib/api'
import { pageTitle, useDocumentTitle } from '../lib/document-title'
import { slugFromName } from '../lib/business-categories'

type Section = 'products' | 'categories' | 'option-groups' | 'stations'
type Draft = { id?: number; name: string; slug: string; description: string; sort_order: number; is_active: boolean; is_available: boolean; menu_category_id: number; station_id: number | null; price: string; prep_minutes: number; ingredients: string; allergens: string }
const empty: Draft = { name: '', slug: '', description: '', sort_order: 0, is_active: true, is_available: true, menu_category_id: 0, station_id: null, price: '0.00', prep_minutes: 0, ingredients: '', allergens: '' }
const fields = (item: Category | Station | Group | Product, section: Section): Draft => ({ id: item.id, name: item.name, slug: item.slug, description: 'description' in item ? item.description || '' : '', sort_order: item.sort_order, is_active: 'is_active' in item ? item.is_active : true, is_available: 'is_available' in item ? item.is_available : true, menu_category_id: section === 'products' ? (item as Product).menu_category_id : 0, station_id: section === 'products' ? (item as Product).station_id : null, price: section === 'products' ? euros((item as Product).price_cents) : '0.00', prep_minutes: section === 'products' ? (item as Product).prep_minutes : 0, ingredients: section === 'products' ? (item as Product).ingredients || '' : '', allergens: section === 'products' ? (item as Product).allergens || '' : '' })
const sectionLabel: Record<Section, string> = { products: 'Products', categories: 'Categories', 'option-groups': 'Choices', stations: 'Stations' }
const sectionNoun: Record<Section, string> = { products: 'product', categories: 'category', 'option-groups': 'group', stations: 'station' }
const sectionPlural: Record<Section, string> = { products: 'products', categories: 'categories', 'option-groups': 'choice groups', stations: 'stations' }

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
  const [removingImage, setRemovingImage] = useState<Product | null>(null)
  const requestId = useRef(0)
  const busyRef = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)
  useDocumentTitle(pageTitle('Menu', branch?.name))
  const editorHeading = useRef<HTMLHeadingElement>(null)
  const [editorOpened, setEditorOpened] = useState(0)

  // Below the lg breakpoint the editor sits under the list, out of sight: take the reader to it.
  useEffect(() => {
    if (editorOpened === 0 || window.matchMedia('(min-width: 64rem)').matches) return
    // Queued, so it runs after the "Discard unsaved changes?" dialog hands focus back to the list.
    queueMicrotask(() => {
      const heading = editorHeading.current
      if (!heading) return
      heading.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      heading.focus({ preventScroll: true })
    })
  }, [editorOpened])

  const groupsChanged = selectedProduct !== null && JSON.stringify(assignments.map(({ id, min_selections, max_selections, sort_order }) => ({ id, min_selections, max_selections, sort_order }))) !== JSON.stringify(selectedProduct.groups.map(({ id, min_selections, max_selections, sort_order }) => ({ id, min_selections, max_selections, sort_order })))
  const dirty = (draft !== null && JSON.stringify(draft) !== original) || choiceDraft !== null || groupsChanged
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
      setEditorOpened((count) => count + 1)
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
      const base = { name: draft.name.trim(), slug: draft.slug.trim() || slugFromName(draft.name), sort_order: draft.sort_order }
      const body = section === 'products' ? { ...base, description: draft.description || null, ingredients: draft.ingredients || null, allergens: draft.allergens || null, menu_category_id: draft.menu_category_id, station_id: draft.station_id, price_cents: cents(draft.price), prep_minutes: draft.prep_minutes, is_available: draft.is_available } : section === 'stations' ? { ...base, is_active: draft.is_active } : { ...base, description: draft.description || null, is_active: draft.is_active }
      const saved = draft.id ? await menu.update<Category | Station | Group | Product>(id, section, draft.id, body) : await menu.create<Category | Station | Group | Product>(id, section, body)
      const updated = fields(saved, section); setDraft(updated); setOriginal(JSON.stringify(updated))
      if (section === 'products') {
        let product = saved as Product
        if (groupsChanged && selectedProduct?.id === product.id) product = { ...product, groups: await menu.assignments(id, product.id, assignments.map(({ id, min_selections, max_selections, sort_order }) => ({ id, min_selections, max_selections, sort_order }))) }
        setSelectedProduct(product); setAssignments(product.groups || [])
      }
    }, draft.id ? 'Changes saved.' : 'Created successfully.')
  }

  // Straight from the list: no need to open the dish to mark it sold out.
  async function toggleSoldOut(product: Product) {
    if (busyRef.current) return
    const isAvailable = !product.is_available
    // The switch moves at once; if the save fails it moves back and the error shows.
    const show = (value: boolean) => setProducts((rows) => rows.map((row) => row.id === product.id ? { ...row, is_available: value } : row))
    show(isAvailable)
    await perform(async () => {
      let saved: Product
      try { saved = await menu.update<Product>(id, 'products', product.id, { is_available: isAvailable }) }
      catch (cause) { show(product.is_available); throw cause }
      if (draft?.id === product.id && section === 'products') {
        // Keep any other unsaved edits in the open form.
        setDraft((prev) => prev ? { ...prev, is_available: saved.is_available } : prev)
        setOriginal((prev) => JSON.stringify({ ...JSON.parse(prev), is_available: saved.is_available }))
        setSelectedProduct((prev) => prev ? { ...prev, is_available: saved.is_available } : prev)
      }
    }, isAvailable ? `${product.name} is available again.` : `${product.name} is sold out.`)
  }

  async function saveChoice(event: FormEvent) {
    event.preventDefault(); if (!draft?.id || !choiceDraft) return
    await perform(async () => { await menu.choice(id, draft.id!, { name: choiceDraft.name.trim(), slug: choiceDraft.slug.trim() || slugFromName(choiceDraft.name), price_delta_cents: cents(choiceDraft.price, true), sort_order: choiceDraft.sort_order, is_available: choiceDraft.is_available }, choiceDraft.id); setChoiceDraft(null) }, 'Choice saved.')
  }

  async function upload(file?: File) {
    if (!selectedProduct || !file) return
    await perform(async () => { const saved = await menu.image(id, selectedProduct.id, file); setSelectedProduct(saved); if (fileRef.current) fileRef.current.value = '' }, 'Image saved.')
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Manager workspace" title="Invalid branch address" description="Choose a branch from your account to manage its menu." /></main>
  }
  const rows = section === 'products' ? products : section === 'categories' ? categories : section === 'stations' ? stations : groups
  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview` },
    { label: 'Branch', to: `/manage/branches/${id}` },
    { label: 'Orders', to: `/manage/branches/${id}/orders` },
    { label: 'Menu', to: `/manage/branches/${id}/menu`, active: true },
    { label: 'Staff', to: `/manage/branches/${id}/staff` },
    { label: 'Reports', to: `/manage/branches/${id}/reports` },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Branch workspace" trailing={branch && <span className="text-xs text-sofra-muted">{branch.name}</span>} />

    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant.name || 'Sofra management'}
        title={branch ? `${branch.name} menu` : 'Branch menu'}
        meta={<><span className="tabular-nums">{products.length} {products.length === 1 ? 'product' : 'products'}</span><span aria-hidden="true">·</span><span className="tabular-nums">{categories.length} {categories.length === 1 ? 'category' : 'categories'}</span><span aria-hidden="true">·</span><span className="tabular-nums">{groups.length} {groups.length === 1 ? 'choice group' : 'choice groups'}</span></>}
      />
    </div>

    <div className="mt-6">
      <FilterBar
        label="Menu management section"
        value={section}
        onChange={(value) => changeSection(value as Section)}
        options={(['products', 'categories', 'option-groups', 'stations'] as const).map((value) => ({ value, label: sectionLabel[value] }))}
      />
    </div>

    <div className="mt-5 space-y-2">
      <Feedback error={error} success={success} />
      {Object.entries(fieldErrors).length > 0 && <ul className="border-l-2 border-sofra-error bg-sofra-error-soft px-4 py-3 text-sm leading-6 text-sofra-error" aria-label="Fields requiring correction">{Object.entries(fieldErrors).map(([field, messages]) => <li key={field}><strong>{field.replaceAll('_', ' ')}:</strong> {messages.join(' ')}</li>)}</ul>}
      {saving && <p role="status" className="text-sm text-sofra-muted">Saving changes…</p>}
    </div>

    {loading && <p role="status" className="mt-8 text-sm text-sofra-muted">Loading menu…</p>}
    {!loading && !branch && <div className="mt-8"><EmptyState eyebrow="Menu unavailable" title="This menu could not be loaded." description={error || 'The branch could not be opened.'} action={<button className={ui.secondary} onClick={() => void refresh()}>Retry</button>} /></div>}

    {!loading && branch && <div className="mt-6 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section className={`${ui.card} min-w-0`} aria-label={`${sectionLabel[section]} list`}>
        <SectionHeader
          title={sectionLabel[section]}
          actions={<button className={ui.primary} onClick={() => open(section)}>Add {sectionNoun[section]}</button>}
        />

        {section === 'products' && <div className="mt-5 grid gap-3 border-y border-sofra-line py-4 sm:grid-cols-2">
          <Field label="Search products"><input className={ui.input} value={search} onChange={(e) => { setPage(1); setSearch(e.target.value) }} /></Field>
          <Field label="Category"><select className={ui.input} value={categoryFilter} onChange={(e) => { setPage(1); setCategoryFilter(Number(e.target.value)) }}><option value={0}>All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Availability"><select className={ui.input} value={availability} onChange={(e) => { setPage(1); setAvailability(e.target.value) }}><option value="all">All products</option><option value="1">Available</option><option value="0">Unavailable</option></select></Field>
        </div>}

        {rows.length === 0
          ? <p className="py-10 text-sm text-sofra-muted">No {sectionPlural[section]} yet.</p>
          : <ul className="mt-2 divide-y divide-sofra-line">{rows.map((item) => <li key={item.id} className="flex items-center gap-3">
            <button type="button" className="flex min-w-0 flex-1 items-center gap-3 py-4 text-left transition-colors duration-200 hover:text-sofra-burgundy" onClick={() => open(section, item)}>
              {'image_url' in item && item.image_url && <span className="h-12 w-12 shrink-0 overflow-hidden border border-sofra-line">
                <ProductMedia imageUrl={item.image_url} name={item.name} fallback={false} className="h-full w-full object-cover" />
              </span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.name}</span>
                <span className="block text-sm text-sofra-muted">{'price_cents' in item ? `${euroFromCents(item.price_cents)} · ${item.category?.name}` : 'products_count' in item ? `${item.products_count} products` : 'choices' in item ? `${item.choices.length} choices` : ''}</span>
              </span>
              {!('price_cents' in item) && <span className="shrink-0 text-sm font-semibold text-sofra-muted">Edit</span>}
            </button>
            {'price_cents' in item && <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-sofra-sm border px-3 text-sm font-semibold transition-colors duration-200 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${item.is_available ? 'border-sofra-line text-sofra-muted hover:border-sofra-teal/50' : 'border-sofra-error/40 bg-sofra-error-soft text-sofra-error'}`}>
              <input type="checkbox" checked={!item.is_available} disabled={saving} onChange={() => void toggleSoldOut(item as Product)} />
              Sold out<span className="sr-only">: {item.name}</span>
            </label>}
          </li>)}</ul>}

        {section === 'products' && lastPage > 1 && <div className="mt-4 flex items-center justify-between gap-3 border-t border-sofra-line pt-4 text-sm tabular-nums text-sofra-muted"><button disabled={page <= 1} className={ui.secondary} onClick={() => setPage(page - 1)}>Previous</button><span>{page} / {lastPage}</span><button disabled={page >= lastPage} className={ui.secondary} onClick={() => setPage(page + 1)}>Next</button></div>}
      </section>

      <section className={`${ui.card} min-w-0`} aria-label="Editor">
        {!draft
          ? <p className="py-10 text-sm text-sofra-muted">Pick a {sectionNoun[section]} to edit.</p>
          : <>
            <SectionHeader
              headingRef={editorHeading}
              title={draft.id ? `Edit ${draft.name}` : `New ${sectionNoun[section]}`}
              description={draft.id ? 'Customers see changes when you save.' : 'Only this branch gets it.'}
              actions={<button type="button" className={ui.secondary} onClick={() => switchTo(() => { setDraft(null); setSelectedProduct(null); setChoiceDraft(null) })}>Cancel</button>}
            />
            <form className="mt-5 space-y-6" onSubmit={(event) => void save(event)}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" error={fieldErrors.name?.join(' ')}><input required minLength={2} maxLength={160} className={ui.input} value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} /></Field>
                {section !== 'products' && <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold text-sofra-ink"><input type="checkbox" checked={draft.is_active} onChange={(e) => updateDraft({ is_active: e.target.checked })} />Active</label>}
              </div>

              {section !== 'stations' && <Field label="Description"><textarea className={ui.input} rows={3} maxLength={4000} value={draft.description} onChange={(e) => updateDraft({ description: e.target.value })} /></Field>}

              {section === 'products' && <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Category" error={fieldErrors.menu_category_id?.join(' ')}><select required className={ui.input} value={draft.menu_category_id || ''} onChange={(e) => updateDraft({ menu_category_id: Number(e.target.value) })}><option value="">Choose category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}{!c.is_active ? ' (inactive)' : ''}</option>)}</select></Field>
                  <Field label="Price (€)" error={fieldErrors.price_cents?.join(' ')}><input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" className={ui.input} value={draft.price} onChange={(e) => updateDraft({ price: e.target.value })} /></Field>
                  <Field label="Preparation minutes"><input required type="number" min={0} max={240} className={ui.input} value={draft.prep_minutes} onChange={(e) => updateDraft({ prep_minutes: Number(e.target.value) })} /></Field>
                  <Field label="Kitchen station" error={fieldErrors.station_id?.join(' ')}><select className={ui.input} value={draft.station_id || ''} onChange={(e) => updateDraft({ station_id: e.target.value ? Number(e.target.value) : null })}><option value="">No station</option>{stations.map((s) => <option key={s.id} value={s.id}>{s.name}{!s.is_active ? ' (inactive)' : ''}</option>)}</select></Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Ingredients"><textarea className={ui.input} rows={3} maxLength={4000} value={draft.ingredients} onChange={(e) => updateDraft({ ingredients: e.target.value })} /></Field>
                  <Field label="Declared allergens"><textarea className={ui.input} rows={3} maxLength={4000} value={draft.allergens} onChange={(e) => updateDraft({ allergens: e.target.value })} /></Field>
                </div>
                <label className="flex min-h-11 items-center gap-2 border border-sofra-line bg-sofra-sand/25 px-3.5 text-sm font-semibold text-sofra-ink"><input type="checkbox" checked={!draft.is_available} onChange={(e) => updateDraft({ is_available: !e.target.checked })} />Sold out</label>
              </>}

              {/* Opens by itself when the server rejects a slug. A blank slug is made from the name. */}
              <details open={Boolean(fieldErrors.slug) || undefined} className="border-t border-sofra-line pt-2">
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-sofra-teal">Advanced</summary>
                <div className="mt-2 grid gap-4 sm:grid-cols-2">
                  <Field label="Slug" error={fieldErrors.slug?.join(' ')}><input pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder={slugFromName(draft.name)} className={ui.input} value={draft.slug} onChange={(e) => updateDraft({ slug: e.target.value })} /></Field>
                  <Field label="Sort order"><input type="number" min={0} max={65535} className={ui.input} value={draft.sort_order} onChange={(e) => updateDraft({ sort_order: Number(e.target.value) })} /></Field>
                </div>
              </details>

              {section === 'products' && selectedProduct && <div className="space-y-6 border-t border-sofra-line pt-6">
                <div>
                  <SectionHeader as="h3" title="Photo" description="JPEG, PNG or WebP, up to 5 MB." />
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {selectedProduct.image_url && <div className="h-24 w-24 overflow-hidden border border-sofra-line"><ProductMedia imageUrl={selectedProduct.image_url} name={selectedProduct.name} className="h-full w-full object-cover" /></div>}
                    <label className={`${ui.secondary} cursor-pointer has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-sofra-paprika`}>
                      {selectedProduct.image_url ? 'Replace photo' : 'Upload photo'}
                      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={saving} onChange={(e) => void upload(e.target.files?.[0])} />
                    </label>
                    {selectedProduct.image_url && <button type="button" disabled={saving} className="inline-flex min-h-11 items-center text-xs font-semibold text-sofra-error underline underline-offset-4" onClick={() => { setSuccess(''); setRemovingImage(selectedProduct) }}>Remove photo</button>}
                  </div>
                </div>
                <div>
                  <SectionHeader as="h3" title="Choice groups" description="How many can the customer pick?" />
                  {assignments.map((a) => <div key={a.id} className="mt-3 grid gap-3 border border-sofra-line bg-sofra-sand/20 p-3 sm:grid-cols-[1fr_5rem_5rem_auto] sm:items-end">
                    <span className="font-semibold sm:self-center">{a.name}</span>
                    <Field label="Min"><input type="number" min={0} max={20} className={ui.input} value={a.min_selections} onChange={(e) => setAssignments(assignments.map((row) => row.id === a.id ? { ...row, min_selections: Number(e.target.value) } : row))} /></Field>
                    <Field label="Max"><input type="number" min={0} max={20} className={ui.input} value={a.max_selections} onChange={(e) => setAssignments(assignments.map((row) => row.id === a.id ? { ...row, max_selections: Number(e.target.value) } : row))} /></Field>
                    <button type="button" className="inline-flex min-h-11 items-center text-xs font-semibold text-sofra-error underline underline-offset-4" onClick={() => setAssignments(assignments.filter((row) => row.id !== a.id))}>Remove</button>
                  </div>)}
                  <select aria-label="Add choice group" className={`${ui.input} mt-3 max-w-full sm:w-auto`} defaultValue="" onChange={(e) => { const group = groups.find((g) => g.id === Number(e.target.value)); if (group && !assignments.some((a) => a.id === group.id)) setAssignments([...assignments, { id: group.id, name: group.name, min_selections: 0, max_selections: 1, sort_order: assignments.length }]); e.target.value = '' }}>
                    <option value="">Add group…</option>
                    {groups.filter((g) => !assignments.some((a) => a.id === g.id)).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              </div>}

              <div className="border-t border-sofra-line pt-4"><button disabled={saving} className={ui.primary}>{saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create'}</button></div>
            </form>

            {section === 'option-groups' && draft.id && <div className="mt-8 border-t border-sofra-line pt-6">
              <SectionHeader as="h3" title="Choices" description="Each choice can add or subtract from the base price." />
              {groups.find((g) => g.id === draft.id)?.choices.map((choice: Choice) => <button type="button" key={choice.id} className="mt-2 flex w-full justify-between gap-3 border border-sofra-line bg-sofra-sand/20 p-3 text-left transition-colors duration-200 hover:border-sofra-teal/40" onClick={() => setChoiceDraft({ id: choice.id, name: choice.name, slug: choice.slug, price: euros(choice.price_delta_cents), is_available: choice.is_available, sort_order: choice.sort_order })}>
                <span>{choice.name}</span>
                <span className="tabular-nums text-sofra-muted">{signedEuro(choice.price_delta_cents)}</span>
              </button>)}
              <button type="button" className={`${ui.secondary} mt-3`} onClick={() => setChoiceDraft({ name: '', slug: '', price: '0.00', is_available: true, sort_order: 0 })}>Add choice</button>
              {choiceDraft && <form className="mt-4 grid gap-3 border-t border-sofra-line pt-4 sm:grid-cols-2" onSubmit={(e) => void saveChoice(e)}>
                <Field label="Choice name" error={fieldErrors.name?.join(' ')}><input required className={ui.input} value={choiceDraft.name} onChange={(e) => setChoiceDraft({ ...choiceDraft, name: e.target.value })} /></Field>
                <Field label="Price change (€)" error={fieldErrors.price_delta_cents?.join(' ')}><input required inputMode="decimal" className={ui.input} value={choiceDraft.price} onChange={(e) => setChoiceDraft({ ...choiceDraft, price: e.target.value })} /></Field>
                <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold text-sofra-ink"><input type="checkbox" checked={!choiceDraft.is_available} onChange={(e) => setChoiceDraft({ ...choiceDraft, is_available: !e.target.checked })} />Sold out</label>
                <details open={Boolean(fieldErrors.slug) || undefined} className="sm:col-span-2">
                  <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-sofra-teal">Advanced</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <Field label="Slug" error={fieldErrors.slug?.join(' ')}><input pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder={slugFromName(choiceDraft.name)} className={ui.input} value={choiceDraft.slug} onChange={(e) => setChoiceDraft({ ...choiceDraft, slug: e.target.value })} /></Field>
                    <Field label="Sort order"><input type="number" min={0} max={65535} className={ui.input} value={choiceDraft.sort_order} onChange={(e) => setChoiceDraft({ ...choiceDraft, sort_order: Number(e.target.value) })} /></Field>
                  </div>
                </details>
                <div className="flex gap-2"><button disabled={saving} className={ui.primary}>Save choice</button><button type="button" className={ui.secondary} onClick={() => setChoiceDraft(null)}>Cancel</button></div>
              </form>}
            </div>}
          </>}
      </section>
    </div>}

    {removingImage && <ManagementActionDialog key={`remove-image-${removingImage.id}`} title={`Remove the photo of ${removingImage.name}?`} description="The photo is deleted from the menu and from storage. Customers see the dish without a picture until you upload a new one." confirmLabel="Remove photo" destructive requiresReason={false} onConfirm={async () => { const updated = await menu.removeImage(id, removingImage.id); setSelectedProduct(updated); setSuccess('Image removed.'); await refresh() }} onDismiss={() => setRemovingImage(null)} />}
    {pending && <ManagementActionDialog title="Discard unsaved changes?" description="Your edits in this form have not been saved." confirmLabel="Discard changes" destructive requiresReason={false} onConfirm={async () => { pending(); setPending(null) }} onDismiss={() => setPending(null)} />}
    {blocker.state === 'blocked' && <ManagementActionDialog title="Leave this menu?" description="Your edits in this form have not been saved." confirmLabel="Discard and leave" destructive requiresReason={false} onConfirm={async () => { blocker.proceed() }} onDismiss={() => { if (blocker.state === 'blocked') blocker.reset() }} />}
  </main>
}

function euroFromCents(value: number): string {
  return `€${euros(value)}`
}
