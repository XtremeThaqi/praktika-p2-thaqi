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
import { accountKind, membershipLabels, resultsLabel, suspendBlockedReason, userQuery, type AdminUser, type UserFilters } from '../lib/admin-users'
import { management } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { formatDate } from '../lib/time-format'
import { isDemoSite } from '../lib/demo'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)
const emptyFilters: UserFilters = { search: '', status: '', type: '', page: 1 }

function shortDate(iso: string | null): string {
  return formatDate(iso) ?? 'unknown date'
}

function UserRow({ account, viewerId, busy, onSuspend, onReactivate }: { account: AdminUser; viewerId: number; busy: boolean; onSuspend: () => void; onReactivate: () => void }) {
  const kind = accountKind(account)
  const roles = membershipLabels(account)
  const blocked = suspendBlockedReason(account, viewerId)
  const suspended = account.suspended_at !== null

  return <li className={`${ui.card} ${suspended ? 'border-dashed' : ''}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="break-words font-display text-lg leading-snug text-sofra-teal">{account.name}{account.id === viewerId && <span className="ml-2 align-middle font-sans text-xs font-semibold text-sofra-muted">(you)</span>}</h3>
        <p className="break-all text-sm text-sofra-muted">{account.email}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={kind === 'Administrator' ? 'warning' : kind === 'Staff' ? 'info' : 'neutral'}>{kind}</StatusBadge>
        <StatusBadge tone={suspended ? 'danger' : 'success'}>{suspended ? 'Suspended' : 'Active'}</StatusBadge>
      </div>
    </div>
    {roles.length > 0 && <ul className="mt-3 space-y-1 text-sm text-sofra-ink" aria-label={`${account.name}'s branch roles`}>
      {roles.map((role) => <li key={role}>{role}</li>)}
    </ul>}
    <p className="mt-3 text-xs leading-5 text-sofra-muted">
      Joined {shortDate(account.created_at)}{suspended && <> · suspended {shortDate(account.suspended_at)}</>}
    </p>
    <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-sofra-line pt-4">
      {suspended
        ? <button type="button" className={ui.secondary} disabled={busy} onClick={onReactivate}>Reactivate</button>
        : blocked
          ? <p className="text-xs leading-5 text-sofra-muted">{blocked}</p>
          : <button type="button" className={ui.danger} disabled={busy} onClick={onSuspend}>Suspend</button>}
    </div>
  </li>
}

export function AdminUsersPage() {
  const { user } = useAuth()
  const isAdmin = Boolean(user?.is_platform_admin)
  const [filters, setFilters] = useState<UserFilters>(emptyFilters)
  const [search, setSearch] = useState('')
  const [accounts, setAccounts] = useState<AdminUser[]>([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [action, setAction] = useState<{ kind: 'suspend' | 'reactivate'; account: AdminUser } | null>(null)
  const requestId = useRef(0)
  useDocumentTitle(pageTitle('User accounts'))

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const request = ++requestId.current
      setLoading(true)
      setError('')
      void management.users(userQuery(filters))
        .then((page) => { if (active && request === requestId.current) { setAccounts(page.data); setMeta(page.meta) } })
        .catch((cause) => { if (active && request === requestId.current) setError(errorMessage(cause)) })
        .finally(() => { if (active && request === requestId.current) setLoading(false) })
    })
    return () => { active = false }
  }, [isAdmin, filters, reloadKey])

  function applySearch(event: FormEvent) {
    event.preventDefault()
    setSuccess('')
    setFilters({ ...filters, search, page: 1 })
  }

  async function confirm(reason?: string) {
    if (!action) return
    setBusy(true)
    try {
      const updated = action.kind === 'suspend'
        ? await management.suspendUser(action.account.id, reason ?? '')
        : await management.reactivateUser(action.account.id)
      setAccounts((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
      setSuccess(action.kind === 'suspend'
        ? `${updated.name} is suspended and has been signed out. Their orders and roles are kept.`
        : `${updated.name} can sign in again.`)
      setAction(null)
    } finally {
      setBusy(false)
    }
  }

  if (!isAdmin) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="User accounts" description="You do not have access to this area." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const navItems = [
    { label: 'Overview', to: '/admin/overview' },
    { label: 'Restaurants', to: '/admin/restaurants' },
    { label: 'Restaurant types', to: '/admin/categories' },
    { label: 'Users', to: '/admin/users', active: true },
    { label: 'Account', to: '/account' },
  ]
  const filtered = Boolean(filters.search || filters.status || filters.type)

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Administration workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow="Platform administration"
        title="User accounts"
        description="Find any account and suspend it if it is misused. A suspended account is signed out and cannot sign in; its orders, roles and history are kept, and you can reactivate it at any time."
        meta={!loading && !error ? <span>{resultsLabel(meta.total)}{filtered ? ' match these filters' : ''}</span> : undefined}
      />
    </div>
    {demoSite && <DemoReadOnlyNotice>The demo administrator can look at everything but change nothing, because everyone shares this demo.</DemoReadOnlyNotice>}

    <form className={`${ui.card} mt-6`} onSubmit={applySearch} role="search" aria-labelledby="find-accounts-title">
      <SectionHeader id="find-accounts-title" title="Find accounts" />
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-start">
        <Field label="Name or email">
          <input type="search" className={ui.input} value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
        </Field>
        <Field label="Status">
          <select className={ui.input} value={filters.status} onChange={(event) => { setSuccess(''); setFilters({ ...filters, search, status: event.target.value as UserFilters['status'], page: 1 }) }}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </Field>
        <Field label="Type">
          <select className={ui.input} value={filters.type} onChange={(event) => { setSuccess(''); setFilters({ ...filters, search, type: event.target.value as UserFilters['type'], page: 1 }) }}>
            <option value="">All</option>
            <option value="customer">Customers</option>
            <option value="staff">Staff</option>
            <option value="admin">Administrators</option>
          </select>
        </Field>
        <button className={`${ui.primary} sm:justify-self-start lg:mt-7`}>Search</button>
      </div>
    </form>

    <div className="mt-6 space-y-2"><Feedback error={error} success={success} /></div>

    {loading && <p role="status" className="mt-10 text-sm text-sofra-muted">Loading accounts…</p>}
    {!loading && error && <EmptyState className="mt-8" eyebrow="Accounts unavailable" title="The accounts could not be loaded." description={error} action={<button type="button" className={ui.secondary} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>} />}
    {!loading && !error && accounts.length === 0 && <EmptyState className="mt-8" eyebrow="No matches" title="No accounts match these filters." description="Check the spelling, or clear the filters to see every account." action={<button type="button" className={ui.secondary} onClick={() => { setSearch(''); setFilters(emptyFilters) }}>Clear filters</button>} />}

    {!loading && !error && accounts.length > 0 && <section className="mt-8" aria-labelledby="accounts-title">
      <SectionHeader id="accounts-title" title="Accounts" />
      <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0"><ul className="mt-4 grid gap-4 lg:grid-cols-2">
        {accounts.map((account) => <UserRow
          key={account.id}
          account={account}
          viewerId={user?.id ?? 0}
          busy={busy}
          onSuspend={() => { setSuccess(''); setAction({ kind: 'suspend', account }) }}
          onReactivate={() => { setSuccess(''); setAction({ kind: 'reactivate', account }) }}
        />)}
      </ul></fieldset>
      {meta.last_page > 1 && <nav aria-label="Account pages" className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={ui.secondary} disabled={meta.current_page <= 1} onClick={() => setFilters({ ...filters, page: meta.current_page - 1 })}>Previous</button>
        <span className="text-sm tabular-nums text-sofra-muted">Page {meta.current_page} of {meta.last_page}</span>
        <button type="button" className={ui.secondary} disabled={meta.current_page >= meta.last_page} onClick={() => setFilters({ ...filters, page: meta.current_page + 1 })}>Next</button>
      </nav>}
    </section>}

    {action && <ManagementActionDialog
      title={action.kind === 'suspend' ? `Suspend ${action.account.name}?` : `Reactivate ${action.account.name}?`}
      description={action.kind === 'suspend'
        ? 'They will be signed out everywhere and cannot sign in until an administrator reactivates the account. Their orders, branch roles and history are kept. The reason is recorded in the audit log.'
        : 'They will be able to sign in again, with the same orders and branch roles as before.'}
      confirmLabel={action.kind === 'suspend' ? 'Suspend account' : 'Reactivate account'}
      requiresReason={action.kind === 'suspend'}
      destructive={action.kind === 'suspend'}
      onConfirm={confirm}
      onDismiss={() => setAction(null)}
    />}
  </main>
}
