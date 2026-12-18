import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { DemoReadOnlyNotice } from '../components/DemoReadOnlyNotice'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { adminAttention, overviewGroups, type AdminOverview } from '../lib/admin-overview'
import { isDemoSite } from '../lib/demo'
import { management } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)

export function AdminOverviewPage() {
  const { user } = useAuth()
  const isAdmin = Boolean(user?.is_platform_admin)
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const requestId = useRef(0)
  useDocumentTitle(pageTitle('Platform overview'))

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const request = ++requestId.current
      setLoading(true)
      setError('')
      void management.adminOverview()
        .then((data) => { if (active && request === requestId.current) setOverview(data) })
        .catch((cause) => { if (active && request === requestId.current) setError(errorMessage(cause)) })
        .finally(() => { if (active && request === requestId.current) setLoading(false) })
    })
    return () => { active = false }
  }, [isAdmin, reloadKey])

  if (!isAdmin) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="Platform overview" description="You do not have access to this area." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const navItems = [
    { label: 'Overview', to: '/admin/overview', active: true },
    { label: 'Restaurants', to: '/admin/restaurants' },
    { label: 'Restaurant types', to: '/admin/categories' },
    { label: 'Users', to: '/admin/users' },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Administration workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow="Platform administration"
        title="Platform overview"
        description={overview ? <p role="status">{adminAttention(overview)}</p> : 'Counts across Sofra. Open a screen to act on them.'}
        actions={<button type="button" className={ui.secondary} disabled={loading} onClick={() => setReloadKey((value) => value + 1)}>{loading ? 'Loading…' : 'Refresh'}</button>}
      />
    </div>
    {demoSite && <DemoReadOnlyNotice>The demo administrator can look at everything but change nothing, because everyone shares this demo.</DemoReadOnlyNotice>}

    {loading && !overview && <p role="status" className="mt-10 text-sm text-sofra-muted">Loading the overview…</p>}
    {!loading && error && <EmptyState className="mt-8" eyebrow="Overview unavailable" title="The overview could not be loaded." description={error} action={<button type="button" className={ui.secondary} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>} />}

    {overview && !error && <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {overviewGroups(overview).map((group) => <li key={group.key} className={`${ui.card} flex flex-col`}>
        <section aria-labelledby={`group-${group.key}`} className="flex flex-1 flex-col">
          <h2 id={`group-${group.key}`} className="font-display text-xl leading-snug text-sofra-teal">{group.title}</h2>
          <p className={`mt-3 font-display text-4xl leading-none tabular-nums ${group.headline.attention ? 'text-sofra-warning' : 'text-sofra-teal'}`}>{group.headline.value}</p>
          <p className="mt-1 text-sm text-sofra-muted">{group.headline.label}</p>
          <dl className="mt-4 divide-y divide-sofra-line border-t border-sofra-line text-sm">
            {group.figures.map((figure) => <div key={figure.label} className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-sofra-muted">{figure.label}</dt>
              <dd className={`tabular-nums font-semibold ${figure.attention ? 'text-sofra-warning' : 'text-sofra-ink'}`}>{figure.value}</dd>
            </div>)}
          </dl>
          <p className="mt-auto pt-4"><Link className="sofra-link inline-flex min-h-11 items-center font-semibold" to={group.to}>{group.linkLabel}</Link></p>
        </section>
      </li>)}
    </ul>}
  </main>
}
