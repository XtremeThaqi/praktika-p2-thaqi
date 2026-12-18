import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { attentionSummary, openLabel, overviewTiles, pickupWhen, workspaceLinks, type BranchOverview } from '../lib/branch-overview'
import { management } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { statusLabel } from '../lib/order-workflow'
import { orderStatusTone } from '../lib/status-tone'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

const REFRESH_MS = 30_000

const tileTone = {
  warning: 'border-l-sofra-warning',
  info: 'border-l-sofra-teal',
  success: 'border-l-sofra-success',
  danger: 'border-l-sofra-error',
  neutral: 'border-l-sofra-line',
} as const

export function BranchOverviewPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [overview, setOverview] = useState<BranchOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  useDocumentTitle(pageTitle('Overview', overview?.branch.name))
  const requestId = useRef(0)
  const canManage = Boolean(user && (user.is_platform_admin || user.memberships.some((membership) => membership.branch_id === id && membership.role === 'manager')))

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1 || !canManage) return
    let active = true

    const load = (initial: boolean) => {
      const request = ++requestId.current
      if (initial) { setLoading(true); setOverview(null) } else setRefreshing(true)
      setError('')
      void management.overview(id)
        .then((data) => { if (active && request === requestId.current) setOverview(data) })
        .catch((cause) => { if (active && request === requestId.current) setError(errorMessage(cause)) })
        .finally(() => { if (active && request === requestId.current) { setLoading(false); setRefreshing(false) } })
    }

    queueMicrotask(() => { if (active) load(true) })
    // Keep the figures current while the tab is visible; no refresh in a background tab.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(false) }, REFRESH_MS)
    return () => { active = false; window.clearInterval(timer) }
  }, [canManage, id, reloadKey])

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Manager workspace" title="Invalid branch address" description="Choose a branch from your account to open its overview." /></main>
  }
  if (!canManage) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="You do not have manager access to this branch." description="Ask the restaurant administrator to grant manager access, or return to your account to choose another branch." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview`, active: true },
    { label: 'Branch', to: `/manage/branches/${id}` },
    { label: 'Orders', to: `/manage/branches/${id}/orders` },
    { label: 'Menu', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', to: `/manage/branches/${id}/staff` },
    { label: 'Reports', to: `/manage/branches/${id}/reports` },
    { label: 'Account', to: '/account' },
  ]
  const branch = overview?.branch
  const open = branch ? openLabel(branch) : null
  const tiles = overview ? overviewTiles(overview.counts) : []
  const links = workspaceLinks(id, overview?.access ?? { kitchen: false, pickup: false })

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Branch workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant_name ?? 'Sofra management'}
        title={branch ? `Overview · ${branch.name}` : 'Overview'}
        description={overview ? <p role="status">{attentionSummary(overview.counts)}</p> : 'What needs attention right now, from the same orders as the orders, kitchen and pickup screens.'}
        meta={branch && open ? <><StatusBadge tone={open.tone}>{open.text}</StatusBadge><span>{branch.timezone}</span><span aria-hidden="true">·</span><span>Updates every 30 seconds</span></> : undefined}
        actions={<button type="button" className={ui.secondary} disabled={loading || refreshing} onClick={() => setReloadKey((value) => value + 1)}>{loading ? 'Loading…' : refreshing ? 'Updating…' : 'Refresh'}</button>}
      />
    </div>

    {loading && <p role="status" className="mt-10 text-sm text-sofra-muted">Loading the overview…</p>}
    {!loading && error && !overview && <EmptyState className="mt-8" eyebrow="Overview unavailable" title="The overview could not be loaded." description={error} action={<button type="button" className={ui.secondary} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>} />}
    {error && overview && <p role="alert" className="mt-6 border-l-2 border-sofra-error bg-sofra-error-soft px-3 py-2.5 text-sm leading-6 text-sofra-error">The figures could not be updated: {error} They are from the last successful update.</p>}

    {overview && branch && <>
      <section className="mt-8" aria-labelledby="today-title">
        <SectionHeader id="today-title" title="Right now" description="Live orders at this branch. Collected counts today in the branch’s timezone." />
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          {tiles.map((tile) => <li key={tile.key} className={`rounded-sofra border border-l-4 border-sofra-line bg-sofra-paper p-4 sm:p-5 ${tileTone[tile.tone]} ${tile.key === 'completed_today' ? 'col-span-2 lg:col-span-1' : ''}`}>
            <p className="text-sm font-semibold text-sofra-muted">{tile.label}</p>
            <p className={`mt-2 font-display text-4xl leading-none tabular-nums ${tile.emphasis ? (tile.tone === 'danger' ? 'text-sofra-error' : 'text-sofra-warning') : 'text-sofra-teal'}`}>{tile.value}</p>
            <p className="mt-2 text-xs leading-5 text-sofra-muted">{tile.detail}</p>
          </li>)}
        </ul>
        {overview.counts.waiting > 0 && <p className="mt-4 text-sm"><Link className="sofra-link font-semibold" to={`/manage/branches/${id}/orders`}>Review the {overview.counts.waiting === 1 ? 'waiting order' : `${overview.counts.waiting} waiting orders`}</Link></p>}
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="next-title">
          <SectionHeader id="next-title" title="Next pickups" description="Accepted orders, soonest first." />
          {overview.next_pickups.length === 0
            ? <p className="mt-4 rounded-sofra border border-dashed border-sofra-line p-5 text-sm leading-6 text-sofra-muted">No accepted orders right now. New orders appear here once they are accepted.</p>
            : <ol className="mt-4 divide-y divide-sofra-line rounded-sofra border border-sofra-line bg-sofra-paper">
              {overview.next_pickups.map((order) => <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-semibold text-sofra-ink">Order #{order.id}<span className="font-normal text-sofra-muted"> · {order.customer_name ?? 'Customer'}</span></p>
                  <p className={`mt-1 text-sm tabular-nums ${order.late ? 'font-semibold text-sofra-error' : 'text-sofra-muted'}`}>{pickupWhen(order, branch.timezone, overview.server_time_utc)} · {order.item_count} {order.item_count === 1 ? 'item' : 'items'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {order.late && <StatusBadge tone="danger">Late</StatusBadge>}
                  <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
                </div>
              </li>)}
            </ol>}
        </section>

        <section aria-labelledby="workspace-title">
          <SectionHeader id="workspace-title" title="Go to" />
          <ul className="mt-4 divide-y divide-sofra-line rounded-sofra border border-sofra-line bg-sofra-paper">
            {links.map((link) => <li key={link.label} className="p-4">
              {link.to
                ? <Link to={link.to} className="group block min-h-11"><span className="font-semibold text-sofra-teal group-hover:text-sofra-burgundy group-hover:underline">{link.label}</span><span className="mt-0.5 block text-sm leading-6 text-sofra-muted">{link.description}</span></Link>
                : <div className="min-h-11"><span className="font-semibold text-sofra-muted">{link.label}</span><span className="mt-0.5 block text-sm leading-6 text-sofra-muted">{link.unavailable}</span></div>}
            </li>)}
          </ul>
        </section>
      </div>
    </>}
  </main>
}
