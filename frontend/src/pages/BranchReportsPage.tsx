import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Feedback, Field } from '../components/ManagementUI'
import { management, type Branch } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { euro } from '../lib/public-menu'
import { defaultReportRange, reportMetrics, reportProductRows, reportViewState, validateReportRange, type BranchReport } from '../lib/reports'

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

  if (!Number.isInteger(id) || id < 1) return <main className="mx-auto max-w-6xl px-6 py-14">Invalid branch address.</main>
  if (!canManage) return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14"><h1 className="text-3xl font-bold">Branch reports</h1><p className="mt-3 text-stone-700">You do not have manager access to this branch.</p></main>

  const viewState = reportViewState(report, loading, error)
  const metrics = report ? reportMetrics(report, euro) : []
  const products = report ? reportProductRows(report.top_products) : []

  return <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
      <Link to={`/manage/branches/${id}`} className="text-orange-800 underline">Back to branch</Link>
      <Link to={`/manage/branches/${id}/orders`} className="text-orange-800 underline">Manage orders</Link>
      <Link to={`/manage/branches/${id}/menu`} className="text-orange-800 underline">Manage menu</Link>
      <Link to="/account" className="text-orange-800 underline">Account</Link>
    </div>

    <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-orange-800">{branch?.restaurant.name ?? 'Sofra management'}</p>
        <h1 tabIndex={-1} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Reports {branch ? `at ${branch.name}` : ''}</h1>
        <p className="mt-2 max-w-2xl text-stone-700">Review branch orders, collected payments, product demand and preparation performance for a selected calendar period.</p>
      </div>
      <button type="button" className={ui.secondary} disabled={loading || busy} onClick={() => { if (report) void fetchRange(report.range.from, report.range.to, true); else setReloadKey((value) => value + 1) }}>{loading ? 'Loading...' : busy ? 'Updating...' : 'Refresh reports'}</button>
    </div>

    <form className={`${ui.card} mt-6`} onSubmit={(event) => void applyRange(event)} noValidate>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
        <Field label="Start date" hint="First calendar day in the branch timezone.">
          <input required type="date" className={ui.input} value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="End date" hint="Inclusive final calendar day in the branch timezone.">
          <input required type="date" className={ui.input} value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <button className={ui.primary} disabled={loading || busy || !from || !to}>{busy ? 'Applying range...' : 'Apply range'}</button>
      </div>
      <p className="mt-4 text-sm leading-6 text-stone-600">Dates use {branch?.timezone ?? 'the branch timezone'}. The end date is inclusive; the API converts both boundaries to UTC. Revenue reflects payments received in the period, not order totals.</p>
    </form>

    <div className="mt-6"><Feedback error={error} success={success} /></div>

    {viewState === 'loading' && <p role="status" className="mt-10 text-stone-600">Loading branch reports...</p>}

    {viewState === 'error' && !report && <section className={`${ui.card} mt-8`}>
      <h2 className="text-xl font-bold">Reports are unavailable</h2>
      <p className="mt-2 text-stone-600">{error || 'The reports could not be loaded.'}</p>
      <button type="button" className={`${ui.secondary} mt-4`} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>
    </section>}

    {report && <>
      {viewState === 'empty' && <p role="status" className="mt-6 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm leading-6 text-stone-700">No orders were placed in this period. The zero values below are valid results, not missing data.</p>}

      <section aria-labelledby="report-summary-heading" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="report-summary-heading" className="text-2xl font-bold">Summary</h2>
            <p className="mt-1 text-sm text-stone-600">{report.range.from} to {report.range.to} · {report.range.timezone}</p>
          </div>
          {busy && <p role="status" className="text-sm text-stone-600">Updating reports...</p>}
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((metric) => <div key={metric.key} className={ui.card}>
            <dt className="text-sm font-semibold text-stone-600">{metric.label}</dt>
            <dd className="mt-2 text-3xl font-bold tabular-nums tracking-tight">{metric.value}</dd>
            <dd className="mt-2 text-xs leading-5 text-stone-600">{metric.detail}</dd>
          </div>)}
        </dl>
      </section>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className={ui.card} aria-labelledby="top-products-heading">
          <h2 id="top-products-heading" className="text-xl font-bold">Most ordered products</h2>
          <p className="mt-1 text-sm text-stone-600">Top five by quantity, using the product name saved with each order.</p>
          {products.length === 0 ? <p className="mt-5 rounded-xl bg-stone-50 p-4 text-sm text-stone-700">No product sales in this period.</p> : <ol className="mt-5 space-y-4">
            {products.map((product) => <li key={`${product.rank}-${product.product_name}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold"><span className="mr-2 text-stone-500">{product.rank}.</span>{product.product_name}</p>
                <p className="text-sm font-semibold tabular-nums text-stone-700">{product.quantity} ordered</p>
              </div>
              <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-orange-600" style={{ width: `${product.share}%` }} /></div>
            </li>)}
          </ol>}
        </section>

        <section className={ui.card} aria-labelledby="closed-orders-heading">
          <h2 id="closed-orders-heading" className="text-xl font-bold">Cancelled and rejected</h2>
          <p className="mt-1 text-sm text-stone-600">Counted separately and never included in sold products or collected revenue.</p>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
              <dt className="text-sm font-semibold text-stone-600">Cancelled orders</dt>
              <dd className="mt-2 text-3xl font-bold tabular-nums">{report.summary.cancelled_orders}</dd>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
              <dt className="text-sm font-semibold text-stone-600">Rejected orders</dt>
              <dd className="mt-2 text-3xl font-bold tabular-nums">{report.summary.rejected_orders}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-5 text-stone-600">Orders are counted by their placement date. Collected revenue uses the paid timestamp, so an order paid in this period is included even if it was placed earlier.</p>
        </section>
      </div>

      <p className="mt-6 text-xs leading-5 text-stone-500">Preparation average uses the order's recorded preparation start and first ready transition. Late-ready counts each eligible order once when that ready transition happened after the confirmed estimated ready time. Both metrics use orders placed in the selected period and exclude cancelled and rejected orders.</p>
    </>}
  </main>
}
