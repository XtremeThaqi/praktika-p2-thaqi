import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { publicMenu, type PublicBranchSummary, type PublicPage } from '../lib/public-menu'

type LoadState = 'loading' | 'ready' | 'error'

const pageSize = 12

function MenuCard({ branch }: { branch: PublicBranchSummary }) {
  const count = branch.available_products_count
  return (
    <li className="sofra-rise">
      <Link
        to={`/menu/${branch.id}`}
        className="group flex h-full flex-col rounded-[1.75rem] border border-white/10 bg-white/[0.035] p-6 transition duration-300 hover:border-amber-300/40 hover:bg-white/[0.06] motion-safe:hover:-translate-y-1"
      >
        <div className="flex items-start justify-between gap-4">
          <span className="text-[0.68rem] font-semibold uppercase tracking-[0.28em] text-amber-300/85">{branch.city}</span>
          <span className="shrink-0 rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs tabular-nums text-stone-400">
            {count} {count === 1 ? 'dish' : 'dishes'}
          </span>
        </div>
        <h2 className="mt-9 font-display text-3xl leading-tight text-stone-50">{branch.restaurant.name}</h2>
        <p className="mt-1 text-sm font-medium text-stone-400">{branch.name}</p>
        {branch.restaurant.description && <p className="mt-4 line-clamp-2 text-sm leading-6 text-stone-400">{branch.restaurant.description}</p>}
        <div className="mt-auto flex items-end justify-between gap-4 pt-8">
          <span className="min-w-0 truncate text-xs text-stone-400">{branch.address_line_1}</span>
          <span className="shrink-0 text-xs font-semibold uppercase tracking-[0.18em] text-amber-200/90 transition group-hover:text-amber-200">
            View menu <span aria-hidden="true">→</span>
          </span>
        </div>
      </Link>
    </li>
  )
}

function LoadingCards() {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="rounded-[1.75rem] border border-white/10 bg-white/[0.025] p-6 motion-reduce:animate-none animate-pulse">
          <div className="flex justify-between gap-4">
            <span className="h-3 w-20 rounded-full bg-white/10" />
            <span className="h-5 w-16 rounded-full bg-white/[0.07]" />
          </div>
          <span className="mt-10 block h-8 w-2/3 rounded-xl bg-white/10" />
          <span className="mt-2 block h-4 w-1/2 rounded-lg bg-white/[0.06]" />
          <span className="mt-6 block h-4 w-full rounded-lg bg-white/[0.05]" />
          <span className="mt-2 block h-4 w-4/5 rounded-lg bg-white/[0.05]" />
          <div className="mt-10 flex justify-between gap-4 border-t border-white/10 pt-5">
            <span className="h-3 w-1/3 rounded-full bg-white/[0.06]" />
            <span className="h-3 w-20 rounded-full bg-white/10" />
          </div>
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

  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute left-1/3 top-0 h-px w-2/3 bg-gradient-to-r from-transparent via-amber-300/30 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-16 sm:px-8 sm:pb-24 sm:pt-24">
          <p className="sofra-rise text-xs font-semibold uppercase tracking-[0.32em] text-amber-300/85">Sofra menus</p>
          <h1 className="sofra-rise mt-6 max-w-3xl font-display text-5xl leading-[1.02] tracking-tight text-stone-50 sm:text-7xl">
            A good menu is<br /><span className="text-amber-200">an invitation.</span>
          </h1>
          <p className="sofra-rise mt-7 max-w-xl text-base leading-7 text-stone-400 sm:text-lg sm:leading-8">
            Browse published menus from local restaurants. Discover the dishes, real prices, and customization choices before you choose where to eat.
          </p>
          <div className="sofra-rise mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-stone-400">
            <span className="inline-flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />No account needed</span>
            <span className="tabular-nums" role="status" aria-live="polite">
              {state === 'loading' ? 'Finding published menus…' : state === 'error' ? 'Menus could not be loaded' : `${totalLabel} available`}
            </span>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14" aria-labelledby="published-menus">
        <div className="flex flex-col gap-6 border-b border-white/10 pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="published-menus" className="font-display text-2xl text-stone-100">Published menus</h2>
            <p className="mt-2 text-sm text-stone-400">Only branches with available dishes are shown.</p>
          </div>
          <div className="w-full sm:max-w-sm" role="search">
            <label htmlFor="menu-search" className="mb-2 block text-xs font-semibold uppercase tracking-[0.18em] text-stone-400">Search menus</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-500" aria-hidden="true">⌕</span>
              <input
                id="menu-search"
                type="search"
                maxLength={100}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Restaurant, branch, or city"
                className="w-full rounded-full border border-white/15 bg-white/[0.04] py-3 pl-10 pr-24 text-sm text-stone-100 placeholder:text-stone-500 focus:border-amber-300/50 focus:outline-none focus:ring-2 focus:ring-amber-300/20"
              />
              {search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(''); setQuery(''); setPage(1) }} className="absolute right-2 top-1/2 min-h-11 -translate-y-1/2 rounded-full px-3 text-xs font-semibold text-stone-400 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">Clear</button>}
            </div>
          </div>
        </div>

        <div className="mt-8" aria-busy={state === 'loading'}>
          {state === 'loading' && branches.length === 0 && <><p className="sr-only" role="status">Loading published menus…</p><LoadingCards /></>}

          {state === 'error' && <div role="alert" className="rounded-[1.75rem] border border-red-300/20 bg-red-400/[0.06] p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-red-300/80">Connection problem</p>
            <h3 className="mt-3 font-display text-2xl text-stone-100">We couldn’t load the menus.</h3>
            <p className="mt-2 max-w-xl text-sm leading-6 text-stone-400">{error}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-5 rounded-full bg-amber-300 px-5 py-2.5 text-sm font-semibold text-stone-950 transition hover:bg-amber-200">Try again</button>
          </div>}

          {state === 'ready' && branches.length === 0 && <div className="rounded-[1.75rem] border border-white/10 bg-white/[0.025] p-8 text-center sm:p-14">
            <p className="font-display text-3xl text-stone-100">{query ? 'No menus match that search.' : 'The table is still being set.'}</p>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-stone-400">
              {query ? `We couldn’t find a published menu for “${query}”. Try a restaurant, branch, or city name.` : 'Published menus will appear here once a restaurant branch has available dishes to show.'}
            </p>
            {query
              ? <button type="button" onClick={() => { setSearch(''); setQuery(''); setPage(1) }} className="mt-6 rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-200 hover:border-amber-300/40 hover:text-amber-200">Clear search</button>
              : <Link to="/" className="mt-6 inline-block rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-200 hover:border-amber-300/40 hover:text-amber-200">Back to Sofra</Link>}
          </div>}

          {branches.length > 0 && <>
            <p className="mb-5 text-xs font-semibold uppercase tracking-[0.22em] text-stone-400">{query ? `${totalLabel} for “${query}”` : totalLabel}</p>
            <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {branches.map((branch) => <MenuCard key={branch.id} branch={branch} />)}
            </ul>
          </>}
        </div>

        {meta.last_page > 1 && <nav aria-label="Menu pages" className="mt-10 flex items-center justify-between gap-4 border-t border-white/10 pt-6">
          <button type="button" disabled={page <= 1 || state === 'loading'} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-300 transition hover:border-amber-300/40 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-35">Previous</button>
          <span className="text-sm tabular-nums text-stone-400">Page {meta.current_page} of {meta.last_page}</span>
          <button type="button" disabled={page >= meta.last_page || state === 'loading'} onClick={() => setPage((value) => value + 1)} className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-300 transition hover:border-amber-300/40 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-35">Next</button>
        </nav>}
      </section>
    </main>
  )
}
