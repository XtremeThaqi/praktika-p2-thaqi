import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { Feedback, Field } from '../components/ManagementUI'
import { DEMO_READ_ONLY_ID, DemoReadOnlyNotice } from '../components/DemoReadOnlyNotice'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { ApiError } from '../lib/api'
import { categoriesSummary, categoryDraftErrors, restaurantsLabel, slugFromName, type AdminCategory, type CategoryDraft } from '../lib/business-categories'
import { management } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { isDemoSite } from '../lib/demo'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

type Errors = Partial<Record<keyof CategoryDraft, string>>

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)
const emptyDraft: CategoryDraft = { name: '', slug: '', description: '' }

function apiFieldErrors(cause: unknown): Errors | null {
  if (!(cause instanceof ApiError)) return null
  const errors: Errors = {}
  for (const key of ['name', 'slug', 'description'] as const) {
    if (cause.fields[key]) errors[key] = cause.fields[key].join(' ')
  }
  return Object.keys(errors).length ? errors : null
}

/** Name, web address name and description. The slug follows the name until it is edited by hand. */
function CategoryFields({ draft, errors, busy, onChange, autoSlug }: { draft: CategoryDraft; errors: Errors; busy: boolean; onChange: (draft: CategoryDraft) => void; autoSlug: boolean }) {
  return <>
    <Field label="Name" error={errors.name}>
      <input required className={ui.input} value={draft.name} maxLength={160} disabled={busy} onChange={(event) => onChange({ ...draft, name: event.target.value, slug: autoSlug ? slugFromName(event.target.value) : draft.slug })} />
    </Field>
    <Field label="Web address name" hint="Used in filter links, like /menu?category=grill-house." error={errors.slug}>
      <input required className={ui.input} value={draft.slug} maxLength={120} disabled={busy} spellCheck={false} onChange={(event) => onChange({ ...draft, slug: event.target.value })} />
    </Field>
    <div className="sm:col-span-2">
      <Field label="Description" hint="Optional. Up to 500 characters." error={errors.description}>
        <textarea rows={2} className={ui.input} value={draft.description} maxLength={500} disabled={busy} onChange={(event) => onChange({ ...draft, description: event.target.value })} />
      </Field>
    </div>
  </>
}

function CategoryRow({ category, others, busy, onSave, onToggle }: {
  category: AdminCategory
  others: AdminCategory[]
  busy: boolean
  onSave: (draft: CategoryDraft) => Promise<Errors | null>
  onToggle: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<CategoryDraft>({ name: category.name, slug: category.slug, description: category.description ?? '' })
  const [errors, setErrors] = useState<Errors>({})
  const editButton = useRef<HTMLButtonElement>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const problems = categoryDraftErrors(draft, others)
    setErrors(problems)
    if (Object.keys(problems).length) return
    const apiErrors = await onSave(draft)
    if (apiErrors) { setErrors(apiErrors); return }
    setEditing(false)
    queueMicrotask(() => editButton.current?.focus())
  }

  return <li className={`${ui.card} ${category.is_active ? '' : 'border-dashed'}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="break-words font-display text-lg leading-snug text-sofra-teal">{category.name}</h3>
        <p className="break-all font-mono text-xs text-sofra-muted">{category.slug}</p>
        {category.description && <p className="mt-2 text-sm leading-6 text-sofra-muted">{category.description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge>{restaurantsLabel(category.restaurants_count)}</StatusBadge>
        <StatusBadge tone={category.is_active ? 'success' : 'neutral'}>{category.is_active ? 'Active' : 'Inactive'}</StatusBadge>
      </div>
    </div>
    {editing
      ? <form className="mt-4 grid gap-4 border-t border-sofra-line pt-4 sm:grid-cols-2" onSubmit={(event) => void submit(event)} noValidate aria-label={`Edit ${category.name}`}>
        <CategoryFields draft={draft} errors={errors} busy={busy} onChange={setDraft} autoSlug={false} />
        <div className="flex flex-wrap justify-end gap-3 sm:col-span-2">
          <button type="button" className={ui.secondary} disabled={busy} onClick={() => { setEditing(false); setErrors({}); setDraft({ name: category.name, slug: category.slug, description: category.description ?? '' }); queueMicrotask(() => editButton.current?.focus()) }}>Cancel</button>
          <button className={ui.primary} disabled={busy}>Save changes</button>
        </div>
      </form>
      : <div className="mt-4 flex flex-wrap justify-end gap-3 border-t border-sofra-line pt-4">
        <button ref={editButton} type="button" className={ui.secondary} disabled={busy} onClick={() => setEditing(true)}>Edit</button>
        <button type="button" className={category.is_active ? ui.danger : ui.secondary} disabled={busy} onClick={onToggle}>{category.is_active ? 'Deactivate' : 'Reactivate'}</button>
      </div>}
  </li>
}

export function BusinessCategoriesPage() {
  const { user } = useAuth()
  const isAdmin = Boolean(user?.is_platform_admin)
  const [categories, setCategories] = useState<AdminCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [draft, setDraft] = useState<CategoryDraft>(emptyDraft)
  const [slugEdited, setSlugEdited] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [toggling, setToggling] = useState<AdminCategory | null>(null)
  useDocumentTitle(pageTitle('Restaurant types'))

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setLoading(true)
      setError('')
      void management.allCategories()
        .then((data) => { if (active) setCategories(data) })
        .catch((cause) => { if (active) setError(errorMessage(cause)) })
        .finally(() => { if (active) setLoading(false) })
    })
    return () => { active = false }
  }, [isAdmin, reloadKey])

  async function create(event: FormEvent) {
    event.preventDefault()
    setSuccess('')
    setError('')
    const problems = categoryDraftErrors(draft, categories)
    setErrors(problems)
    if (Object.keys(problems).length) return
    setBusy(true)
    try {
      const created = await management.createCategory({ name: draft.name.trim(), slug: draft.slug.trim(), description: draft.description.trim() || null })
      setCategories(await management.allCategories())
      setDraft(emptyDraft)
      setSlugEdited(false)
      setSuccess(`${created.name} added. Restaurants can now be given this type.`)
    } catch (cause) {
      const fields = apiFieldErrors(cause)
      if (fields) setErrors(fields)
      else setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function save(category: AdminCategory, next: CategoryDraft): Promise<Errors | null> {
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      const body: Partial<{ name: string; slug: string; description: string | null }> = {}
      if (next.name.trim() !== category.name) body.name = next.name.trim()
      if (next.slug.trim() !== category.slug) body.slug = next.slug.trim()
      if ((next.description.trim() || null) !== category.description) body.description = next.description.trim() || null
      if (Object.keys(body).length) await management.updateCategory(category.id, body)
      setCategories(await management.allCategories())
      setSuccess(Object.keys(body).length ? `${next.name.trim()} saved.` : 'Nothing to save.')
      return null
    } catch (cause) {
      const fields = apiFieldErrors(cause)
      if (!fields) setError(errorMessage(cause))
      return fields ?? {}
    } finally {
      setBusy(false)
    }
  }

  async function toggle(category: AdminCategory) {
    await management.updateCategory(category.id, { is_active: !category.is_active })
    setCategories(await management.allCategories())
    setToggling(null)
    setSuccess(category.is_active ? `${category.name} is inactive. It is hidden from the restaurant filters.` : `${category.name} is active again.`)
  }

  if (!isAdmin) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="Restaurant types" description="You do not have access to this area." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const navItems = [
    { label: 'Overview', to: '/admin/overview' },
    { label: 'Restaurants', to: '/admin/restaurants' },
    { label: 'Restaurant types', to: '/admin/categories', active: true },
    { label: 'Users', to: '/admin/users' },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Administration workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow="Platform administration"
        title="Restaurant types"
        description="The types customers filter by on the restaurant list, like Bakery or Pizzeria. Types are never deleted: deactivating one hides it from the filters and from new restaurants, and restaurants already in it keep it."
        meta={!loading && !error ? <span>{categoriesSummary(categories)}</span> : undefined}
      />
    </div>
    {demoSite && <DemoReadOnlyNotice>The demo administrator can look at everything but change nothing, because everyone shares this demo.</DemoReadOnlyNotice>}

    <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0">
    <form className={`${ui.card} mt-6`} onSubmit={(event) => void create(event)} noValidate aria-labelledby="add-type-title">
      <SectionHeader id="add-type-title" title="Add a type" description="Every change is recorded in the audit log." />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <CategoryFields
          draft={draft}
          errors={errors}
          busy={busy}
          autoSlug={!slugEdited}
          onChange={(next) => { if (next.slug !== draft.slug && next.name === draft.name) setSlugEdited(true); setDraft(next) }}
        />
        <div className="sm:col-span-2"><button className={ui.primary} disabled={busy}>{busy ? 'Saving…' : 'Add type'}</button></div>
      </div>
    </form>
    </fieldset>

    <div className="mt-6 space-y-2"><Feedback error={error} success={success} /></div>

    {loading && <p role="status" className="mt-10 text-sm text-sofra-muted">Loading restaurant types…</p>}
    {!loading && error && categories.length === 0 && <EmptyState className="mt-8" eyebrow="Types unavailable" title="The restaurant types could not be loaded." description={error} action={<button type="button" className={ui.secondary} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>} />}

    {!loading && categories.length > 0 && <section className="mt-8" aria-labelledby="types-list-title">
      <SectionHeader id="types-list-title" title="All types" />
      <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0"><ul className="mt-4 grid gap-4 lg:grid-cols-2">
        {categories.map((category) => <CategoryRow
          key={`${category.id}-${category.name}-${category.slug}-${category.description ?? ''}-${category.is_active}`}
          category={category}
          others={categories.filter((other) => other.id !== category.id)}
          busy={busy}
          onSave={(next) => save(category, next)}
          onToggle={() => { setSuccess(''); setError(''); setToggling(category) }}
        />)}
      </ul></fieldset>
    </section>}

    {toggling && <ManagementActionDialog
      title={toggling.is_active ? `Deactivate ${toggling.name}?` : `Reactivate ${toggling.name}?`}
      description={toggling.is_active
        ? `It will disappear from the restaurant filters and can't be chosen for new restaurants. ${toggling.restaurants_count === 0 ? 'No restaurants use it.' : `${restaurantsLabel(toggling.restaurants_count)} keep${toggling.restaurants_count === 1 ? 's' : ''} this type and stay listed.`}`
        : 'It will show in the restaurant filters again and can be chosen for restaurants.'}
      confirmLabel={toggling.is_active ? 'Deactivate' : 'Reactivate'}
      requiresReason={false}
      destructive={toggling.is_active}
      onConfirm={() => toggle(toggling)}
      onDismiss={() => setToggling(null)}
    />}
  </main>
}
