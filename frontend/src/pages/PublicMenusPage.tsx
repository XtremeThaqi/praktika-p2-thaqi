import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { publicMenu, type PublicBranchSummary, type PublicPage } from '../lib/public-menu'
import { EmptyState } from '../components/ui/EmptyState'

type LoadState = 'loading' | 'ready' | 'error'

const pageSize = 12

function MenuRow({ branch, index }: { branch: PublicBranchSummary; index: number }) {
  const count = branch.available_products_count
  return (
    <li className="group border-b border-sofra-ivory/12">
      <Link
        to={`/menu/${branch.id}`}
        className="grid gap-x-6 gap-y-2 py-6 transition-colors duration-200 hover:bg-white/[0.035] md:grid-cols-[2.5rem_minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_1.25rem] md:items-center"
      >
        <span className="hidden text-[0.65rem] tabular-nums text-sofra-ivory/30 md:block">{String(index).padStart(2, '0')}</span>
        <span className="min-w-0">
          <span className="block break-words font-display text-2xl leading-tight text-sofra-ivory transition-colors duration-200 group-hover:text-sofra-ivory sm:text-3xl">{branch.restaurant.name}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-sofra-ivory/55">
            <span>{branch.name}</span>
            <span aria-hidden="true" className="h-1 w-1 bg-sofra-ivory/25" />
            <span>{branch.city}</span>
            <span aria-hidden="true" className="h-1 w-1 bg-sofra-ivory/25 md:hidden" />
            <span className="tabular-nums md:hidden">{count} {count === 1 ? 'dish' : 'dishes'}</span>
          </span>
          {branch.restaurant.description && <span className="mt-2 line-clamp-1 block max-w-xl text-sm leading-6 text-sofra-ivory/45">{branch.restaurant.description}</span>}
          <span className="mt-2 inline-flex items-center gap-1 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-sofra-ivory/45 md:hidden">View menu <span aria-hidden="true">→</span></span>
        </span>
        <span className="hidden truncate text-sm text-sofra-ivory/50 md:block">{branch.address_line_1}</span>
        <span className="hidden text-right text-sm tabular-nums text-sofra-ivory/65 md:block">
          {count}
          <span className="ml-1 text-xs text-sofra-ivory/35">{count === 1 ? 'dish' : 'dishes'}</span>
        </span>
        <span aria-hidden="true" className="hidden text-sofra-ivory/35 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-sofra-ivory md:block">→</span>
      </Link>
    </li>
  )
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="motion-reduce:animate-none animate-pulse">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="grid gap-x-6 gap-y-3 border-b border-sofra-ivory/10 py-6 md:grid-cols-[2.5rem_minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_1.25rem] md:items-center">
          <span className="hidden h-3 w-4 bg-sofra-ivory/10 md:block" />
          <span>
            <span className="block h-7 w-2/3 bg-sofra-ivory/10" />
            <span className="mt-2 block h-3.5 w-1/3 bg-sofra-ivory/[0.06]" />
          </span>
          <span className="h-3.5 w-2/3 bg-sofra-ivory/[0.06]" />
          <span className="ml-auto hidden h-3.5 w-10 bg-sofra-ivory/[0.06] md:block" />
          <span className="hidden h-3.5 w-4 bg-sofra-ivory/10 md:block" />
        </div>
      ))}
    </div>
  )
}

export function PublicMenusPage() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [branches, setBranches] = useState<PublicBranchSummary[]>([])
  const [meta, setMeta] = useState<PublicPage<PublicBranchSummary>['meta']>({ current_page: 1, last_page: 1, total: 0 })
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    document.title = 'Restaurant menus | Sofra'
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ page: String(page), per_page: String(pageSize) })
    if (query) params.set('search', query)
    // A changed query or page starts a new request; show the loading state until it settles.
    // oxlint-disable-next-line react/set-state-in-effect
    setState('loading')
    setError('')
    publicMenu.branches(params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setBranches(result.data)
        setMeta(result.meta)
        setState('ready')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setState('error')
        setError(cause instanceof ApiError && cause.status === 422
          ? 'That search could not be used. Try a shorter term.'
          : cause instanceof Error ? cause.message : 'The menus could not be loaded.')
      })
    return () => controller.abort()
  }, [query, page, attempt])

  const totalLabel = `${meta.total} ${meta.total === 1 ? 'menu' : 'menus'}`
  const firstResult = (meta.current_page - 1) * pageSize + 1

  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <section className="relative overflow-hidden border-b border-sofra-ivory/15">
        <div className="pointer-events-none absolute right-0 top-0 hidden h-full w-px bg-sofra-ivory/10 lg:block" aria-hidden="true" />
        <div className="sofra-container relative pb-14 pt-14 sm:pb-20 sm:pt-20">
          <p className="sofra-rise sofra-eyebrow text-sofra-ivory/55">Order pickup</p>
          <h1 className="sofra-rise mt-6 max-w-3xl font-display text-5xl leading-[0.98] tracking-[-0.03em] text-sofra-ivory sm:text-6xl">
            Choose the kitchen.<br /><span className="text-sofra-ivory/55">Collect at the counter.</span>
          </h1>
          <p className="sofra-rise mt-7 max-w-xl text-base leading-7 text-sofra-ivory/60 sm:text-lg sm:leading-8">
            Browse published menus from local restaurants, compare real prices and build a pickup order. No account is needed to look around.
          </p>
          <div className="sofra-rise mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-sofra-ivory/55">
            <span className="inline-flex items-center gap-2"><span className="h-1.5 w-1.5 bg-sofra-ivory/60" aria-hidden="true" />No account needed</span>
            <span className="tabular-nums" role="status" aria-live="polite">
              {state === 'loading' ? 'Finding published menus…' : state === 'error' ? 'Menus could not be loaded' : `${totalLabel} available`}
            </span>
          </div>
        </div>
      </section>

      <section className="sofra-container py-10 sm:py-14" aria-labelledby="published-menus">
        <div className="flex flex-col gap-6 border-b border-sofra-ivory/15 pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="sofra-eyebrow text-sofra-ivory/40">Browse</p>
            <h2 id="published-menus" className="mt-2 font-display text-3xl leading-tight text-sofra-ivory sm:text-4xl">Find a kitchen near you</h2>
            <p className="mt-2 text-sm text-sofra-ivory/55">Only branches with dishes available to order are listed.</p>
          </div>
          <div className="w-full sm:max-w-sm" role="search">
            <label htmlFor="menu-search" className="sofra-eyebrow mb-2 block text-sofra-ivory/55">Search menus</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sofra-ivory/40" aria-hidden="true">⌕</span>
              <input
                id="menu-search"
                type="search"
                maxLength={100}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Restaurant, branch, or city"
                className="w-full rounded-sofra border border-sofra-ivory/20 bg-white/[0.04] py-3 pl-10 pr-24 text-sm text-sofra-ivory placeholder:text-sofra-ivory/35 focus:border-sofra-ivory/55 focus:outline-none focus:ring-2 focus:ring-sofra-ivory/20"
              />
              {search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(''); setQuery(''); setPage(1) }} className="absolute right-2 top-1/2 min-h-11 -translate-y-1/2 rounded-sofra px-3 text-xs font-semibold text-sofra-ivory/50 hover:text-sofra-ivory">Clear</button>}
            </div>
          </div>
        </div>

        <div className="mt-4" aria-busy={state === 'loading'}>
          {state === 'loading' && branches.length === 0 && <><p className="sr-only" role="status">Loading published menus…</p><LoadingRows /></>}

          {state === 'error' && <EmptyState
            surface="dark"
            eyebrow="Connection problem"
            title="We couldn’t load the menus."
            description={error}
            action={<button type="button" onClick={() => setAttempt((value) => value + 1)} className="min-h-11 rounded-sofra bg-sofra-ivory px-5 py-2.5 text-sm font-semibold text-sofra-teal transition-colors duration-200 hover:bg-sofra-ivory-deep">Try again</button>}
            className="mt-6"
          />}

          {state === 'ready' && branches.length === 0 && <EmptyState
            surface="dark"
            title={query ? 'No menus match that search.' : 'The table is still being set.'}
            description={query
              ? `We couldn’t find a published menu for “${query}”. Try a restaurant, branch, or city name.`
              : 'Published menus will appear here once a restaurant branch has available dishes to show.'}
            action={query
              ? <button type="button" onClick={() => { setSearch(''); setQuery(''); setPage(1) }} className="min-h-11 rounded-sofra border border-sofra-ivory/25 px-5 py-2.5 text-sm font-semibold text-sofra-ivory transition-colors duration-200 hover:border-sofra-ivory/55">Clear search</button>
              : <Link to="/" className="min-h-11 rounded-sofra border border-sofra-ivory/25 px-5 py-2.5 text-sm font-semibold text-sofra-ivory transition-colors duration-200 hover:border-sofra-ivory/55">Back to Sofra</Link>}
            className="mt-6"
          />}

          {branches.length > 0 && <>
            <div className="flex items-center justify-between border-b border-sofra-ivory/10 py-3">
              <p className="sofra-eyebrow text-sofra-ivory/40">
                {query ? `${totalLabel} for “${query}”` : totalLabel}
              </p>
              {meta.last_page > 1 && <p className="text-xs tabular-nums text-sofra-ivory/40">Page {meta.current_page} of {meta.last_page}</p>}
            </div>
            <ul>
              {branches.map((branch, index) => <MenuRow key={branch.id} branch={branch} index={firstResult + index} />)}
            </ul>
          </>}
        </div>

        {meta.last_page > 1 && <nav aria-label="Menu pages" className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-sofra-ivory/15 pt-5">
          <button type="button" disabled={page <= 1 || state === 'loading'} onClick={() => setPage((value) => Math.max(1, value - 1))} className="min-h-11 rounded-sofra border border-sofra-ivory/20 px-5 py-2.5 text-sm font-semibold text-sofra-ivory/75 transition-colors duration-200 hover:border-sofra-ivory/50 hover:text-sofra-ivory disabled:cursor-not-allowed disabled:opacity-35">Previous</button>
          <span className="text-xs tabular-nums uppercase tracking-[0.14em] text-sofra-ivory/45">Page {meta.current_page} of {meta.last_page}</span>
          <button type="button" disabled={page >= meta.last_page || state === 'loading'} onClick={() => setPage((value) => value + 1)} className="min-h-11 rounded-sofra border border-sofra-ivory/20 px-5 py-2.5 text-sm font-semibold text-sofra-ivory/75 transition-colors duration-200 hover:border-sofra-ivory/50 hover:text-sofra-ivory disabled:cursor-not-allowed disabled:opacity-35">Next</button>
        </nav>}
      </section>
    </main>
  )
}
