import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Feedback, Field } from '../components/ManagementUI'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { management, type Branch } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { euro } from '../lib/public-menu'
import { defaultReportRange, reportMetrics, reportProductRows, reportViewState, validateReportRange, type BranchReport } from '../lib/reports'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

export function BranchReportsPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<Branch | null>(null)
  const [report, setReport] = useState<BranchReport | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  useDocumentTitle(pageTitle('Reports', branch?.name))
  const requestId = useRef(0)
  const canManage = Boolean(user && (user.is_platform_admin || user.memberships.some((membership) => membership.branch_id === id && membership.role === 'manager')))

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1 || !canManage) return
    let active = true

    queueMicrotask(() => {
      if (!active) return
      const request = ++requestId.current
      setLoading(true)
      setError('')
      setSuccess('')
      setBusy(false)
      // Never show a previous branch's figures while the selected branch loads.
      setBranch(null)
      setReport(null)
      setFrom('')
      setTo('')

      void (async () => {
        try {
          const branchData = await management.branch(id)
          if (!active || request !== requestId.current) return
          setBranch(branchData)
          const range = defaultReportRange(branchData.timezone)
          setFrom(range.from)
          setTo(range.to)
          const data = await management.reports(id, range.from, range.to)
          if (!active || request !== requestId.current) return
          setReport(data)
        } catch (cause) {
          if (active && request === requestId.current) setError(errorMessage(cause))
        } finally {
          if (active && request === requestId.current) setLoading(false)
        }
      })()
    })

    return () => { active = false }
  }, [canManage, id, reloadKey])

  async function fetchRange(fromDate: string, toDate: string, announce: boolean) {
    const request = ++requestId.current
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const data = await management.reports(id, fromDate, toDate)
      if (request !== requestId.current) return
      setReport(data)
      if (announce) setSuccess(`Reports updated for ${data.range.from} to ${data.range.to} (${data.range.timezone}).`)
    } catch (cause) {
      if (request === requestId.current) setError(errorMessage(cause))
    } finally {
      if (request === requestId.current) setBusy(false)
    }
  }

  async function applyRange(event: FormEvent) {
    event.preventDefault()
    const problem = validateReportRange(from, to)
    if (problem) {
      setError(problem)
      setSuccess('')
      return
    }

    await fetchRange(from, to, true)
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Manager workspace" title="Invalid branch address" description="Choose a branch from your account to open its reports." /></main>
  }
  if (!canManage) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="You do not have manager access to this branch." description="Ask the restaurant administrator to grant manager access, or return to your account to choose another branch." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const viewState = reportViewState(report, loading, error)
  const metrics = report ? reportMetrics(report, euro) : []
  const products = report ? reportProductRows(report.top_products) : []
  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview` },
    { label: 'Branch', to: `/manage/branches/${id}` },
    { label: 'Orders', to: `/manage/branches/${id}/orders` },
    { label: 'Menu', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', to: `/manage/branches/${id}/staff` },
    { label: 'Reports', to: `/manage/branches/${id}/reports`, active: true },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Branch workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Sofra management'}
        title={branch ? `Reports · ${branch.name}` : 'Reports'}
        description="Review branch orders, collected payments, product demand and preparation performance for a selected calendar period."
        meta={<><span>{branch?.city ?? 'Branch'}</span><span aria-hidden="true">·</span><span>{branch?.timezone ?? 'Branch timezone'}</span></>}
        actions={<button type="button" className={ui.secondary} disabled={loading || busy} onClick={() => { if (report) void fetchRange(report.range.from, report.range.to, true); else setReloadKey((value) => value + 1) }}>{loading ? 'Loading…' : busy ? 'Updating…' : 'Refresh reports'}</button>}
      />
    </div>

    <form className={`${ui.card} mt-6`} onSubmit={(event) => void applyRange(event)} noValidate>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
        <Field label="Start date" hint="First calendar day in the branch timezone.">
          <input required type="date" className={ui.input} value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="End date" hint="Inclusive final calendar day in the branch timezone.">
          <input required type="date" className={ui.input} value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <button className={ui.primary} disabled={loading || busy || !from || !to}>{busy ? 'Applying range…' : 'Apply range'}</button>
      </div>
      <p className="mt-4 max-w-3xl text-sm leading-6 text-sofra-muted">Dates use {branch?.timezone ?? 'the branch timezone'}. The end date is included. Revenue reflects payments received in the period, not order totals.</p>
    </form>

    <div className="mt-6 space-y-2"><Feedback error={error} success={success} /></div>

    {viewState === 'loading' && <p role="status" className="mt-10 text-sm text-sofra-muted">Loading branch reports…</p>}

    {viewState === 'error' && !report && <EmptyState className="mt-8" eyebrow="Reports unavailable" title="Reports are unavailable" description={error || 'The reports could not be loaded.'} action={<button type="button" className={ui.secondary} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>} />}

    {report && <>
      {viewState === 'empty' && <p role="status" className="mt-6 border-l-2 border-sofra-teal bg-sofra-teal-soft px-4 py-3 text-sm leading-6 text-sofra-teal">No orders were placed in this period. The zero values below are valid results, not missing data.</p>}

      <section aria-labelledby="report-summary-heading" className="mt-8">
        <SectionHeader
          id="report-summary-heading"
          eyebrow={loading ? 'Loading' : `${report.range.from} to ${report.range.to}`}
          title="Summary"
          description={`${report.range.timezone} · ${busy ? 'Updating reports…' : 'Collected revenue uses payment timestamps.'}`}
        />
        <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((metric) => <div key={metric.key} className={ui.card}>
            <dt className="text-sm font-semibold text-sofra-muted">{metric.label}</dt>
            <dd className="mt-2 font-display text-3xl leading-none tabular-nums tracking-tight text-sofra-teal">{metric.value}</dd>
            <dd className="mt-2.5 text-xs leading-5 text-sofra-muted">{metric.detail}</dd>
          </div>)}
        </dl>
      </section>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className={ui.card} aria-labelledby="top-products-heading">
          <SectionHeader id="top-products-heading" title="Most ordered products" description="Top five by quantity, using the product name saved with each order." />
          {products.length === 0
            ? <p className="mt-5 border-l-2 border-sofra-line bg-sofra-sand/30 px-4 py-3 text-sm text-sofra-muted">No product sales in this period.</p>
            : <ol className="mt-5 space-y-4">
              {products.map((product) => <li key={`${product.rank}-${product.product_name}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold"><span className="mr-2 text-xs tabular-nums text-sofra-muted">{String(product.rank).padStart(2, '0')}</span>{product.product_name}</p>
                  <p className="text-sm font-semibold tabular-nums text-sofra-ink">{product.quantity} ordered</p>
                </div>
                <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden bg-sofra-sand"><div className="h-full bg-sofra-burgundy" style={{ width: `${product.share}%` }} /></div>
              </li>)}
            </ol>}
        </section>

        <section className={ui.card} aria-labelledby="closed-orders-heading">
          <SectionHeader id="closed-orders-heading" title="Cancelled and rejected" description="Counted separately and never included in sold products or collected revenue." />
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="border border-sofra-line bg-sofra-sand/25 p-4">
              <dt className="text-sm font-semibold text-sofra-muted">Cancelled orders</dt>
              <dd className="mt-2 font-display text-3xl tabular-nums text-sofra-teal">{report.summary.cancelled_orders}</dd>
            </div>
            <div className="border border-sofra-line bg-sofra-sand/25 p-4">
              <dt className="text-sm font-semibold text-sofra-muted">Rejected orders</dt>
              <dd className="mt-2 font-display text-3xl tabular-nums text-sofra-teal">{report.summary.rejected_orders}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-5 text-sofra-muted">Orders are counted by their placement date. Collected revenue uses the paid timestamp, so an order paid in this period is included even if it was placed earlier.</p>
        </section>
      </div>

      <p className="mt-6 border-t border-sofra-line pt-4 text-xs leading-5 text-sofra-muted">Preparation average uses the order’s recorded preparation start and first ready transition. Late-ready counts each eligible order once when that ready transition happened after the confirmed estimated ready time. Both metrics use orders placed in the selected period and exclude cancelled and rejected orders.</p>
    </>}
  </main>
}
