import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { publicMenu, type PublicBranchSummary, type PublicPage } from '../lib/public-menu'
import { EmptyState } from '../components/ui/EmptyState'
import { buttonStyles } from '../components/ui/buttonStyles'
import { RestaurantCard, RestaurantCardSkeleton } from '../components/RestaurantCard'

type LoadState = 'loading' | 'ready' | 'error'

const pageSize = 12

function pageFromParams(value: string | null): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1
}

export function PublicMenusPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQuery = (searchParams.get('search') ?? '').trim().slice(0, 100)
  const [search, setSearch] = useState(initialQuery)
  const [query, setQuery] = useState(initialQuery)
  const [page, setPage] = useState(() => pageFromParams(searchParams.get('page')))
  const [branches, setBranches] = useState<PublicBranchSummary[]>([])
  const [meta, setMeta] = useState<PublicPage<PublicBranchSummary>['meta']>({ current_page: 1, last_page: 1, total: 0 })
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    document.title = 'Restaurant menus | Sofra'
  }, [])

  useEffect(() => {
    const next = search.trim()
    if (next === query) return
    const timer = window.setTimeout(() => {
      setQuery(next)
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, query])

  // Keep the address shareable: the search and page live in the URL.
  const written = useRef({ query: initialQuery, page })
  useEffect(() => {
    written.current = { query, page }
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (query) next.set('search', query)
      else next.delete('search')
      if (page > 1) next.set('page', String(page))
      else next.delete('page')
      return next
    }, { replace: true })
  }, [query, page, setSearchParams])

  // Follow outside navigation to a different search, such as the header link or the home page form.
  const urlQuery = (searchParams.get('search') ?? '').trim().slice(0, 100)
  const urlPage = pageFromParams(searchParams.get('page'))
  useEffect(() => {
    if (urlQuery === written.current.query && urlPage === written.current.page) return
    written.current = { query: urlQuery, page: urlPage }
    // oxlint-disable-next-line react/set-state-in-effect -- the URL changed from outside this page.
    setSearch(urlQuery)
    setQuery(urlQuery)
    setPage(urlPage)
  }, [urlQuery, urlPage])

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
        if (result.data.length === 0 && page > 1 && result.meta.total > 0) {
          setPage(1)
          return
        }
        setBranches(result.data)
        setMeta(result.meta)
        setState('ready')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setState('error')
        setError(cause instanceof ApiError && cause.status === 422
          ? 'That search could not be used. Try a shorter term.'
          : cause instanceof Error ? cause.message : 'The restaurants could not be loaded.')
      })
    return () => controller.abort()
  }, [query, page, attempt])

  function clearSearch() {
    setSearch('')
    setQuery('')
    setPage(1)
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = search.trim()
    if (next === query) return
    setQuery(next)
    setPage(1)
  }

  const totalLabel = `${meta.total} ${meta.total === 1 ? 'restaurant' : 'restaurants'}`

  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <section className="border-b border-sofra-line bg-sofra-ivory" aria-labelledby="menus-heading">
        <div className="sofra-container py-10 sm:py-14">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16">
            <div>
              <h1 id="menus-heading" className="font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-teal sm:text-5xl">
                Restaurant menus
              </h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-sofra-muted">
                Choose a restaurant, order ahead and collect your food at the counter. You can look around without an account.
              </p>
            </div>
            <form role="search" onSubmit={submitSearch} className="w-full">
              <label htmlFor="menu-search" className="sofra-label">Search restaurants</label>
              <div className="relative mt-2">
                <svg viewBox="0 0 20 20" aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sofra-muted" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="9" cy="9" r="5.5" />
                  <path d="m13.5 13.5 3.5 3.5" strokeLinecap="round" />
                </svg>
                <input
                  id="menu-search"
                  type="search"
                  maxLength={100}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Restaurant, branch or city"
                  aria-describedby="menu-search-hint"
                  className="sofra-field pl-10 pr-20"
                />
                {search && <button type="button" onClick={clearSearch} className="absolute right-1.5 top-1/2 min-h-9 -translate-y-1/2 rounded-sofra-sm px-3 text-sm font-semibold text-sofra-muted transition-colors duration-200 hover:text-sofra-paprika-text">Clear</button>}
              </div>
              <p id="menu-search-hint" className="mt-2 text-xs leading-5 text-sofra-muted">Search matches restaurant names, branch names and cities.</p>
            </form>
          </div>
        </div>
      </section>

      <section className="sofra-container py-8 sm:py-12" aria-labelledby="results-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="results-heading" className="text-sm font-semibold text-sofra-ink" role="status" aria-live="polite">
            {state === 'loading'
              ? 'Finding restaurants…'
              : state === 'error'
                ? 'Restaurants could not be loaded'
                : query ? `${totalLabel} for “${query}”` : totalLabel}
          </h2>
          {state === 'ready' && meta.last_page > 1 && <p className="text-sm tabular-nums text-sofra-muted">Page {meta.current_page} of {meta.last_page}</p>}
        </div>

        <div className="mt-5" aria-busy={state === 'loading'}>
          {state === 'loading' && <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => <li key={index}><RestaurantCardSkeleton /></li>)}
          </ul>}

          {state === 'error' && <EmptyState
            title="We couldn’t load the restaurants."
            description={error}
            action={<button type="button" onClick={() => setAttempt((value) => value + 1)} className={buttonStyles({ variant: 'primary' })}>Try again</button>}
          />}

          {state === 'ready' && branches.length === 0 && <EmptyState
            title={query ? 'No restaurants match that search.' : 'No restaurants are taking orders yet.'}
            description={query
              ? `Nothing matched “${query}”. Try a restaurant, branch or city name.`
              : 'Restaurants appear here once they have dishes available to order.'}
            action={query
              ? <button type="button" onClick={clearSearch} className={buttonStyles({ variant: 'secondary' })}>Clear search</button>
              : <Link to="/" className={buttonStyles({ variant: 'secondary' })}>Back to home</Link>}
          />}

          {state === 'ready' && branches.length > 0 && <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {branches.map((branch) => <li key={branch.id}><RestaurantCard branch={branch} /></li>)}
          </ul>}
        </div>

        {meta.last_page > 1 && state !== 'error' && <nav aria-label="Restaurant pages" className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-sofra-line pt-6">
          <button type="button" disabled={page <= 1 || state === 'loading'} onClick={() => setPage((value) => Math.max(1, value - 1))} className={buttonStyles({ variant: 'secondary' })}>Previous</button>
          <span className="text-sm tabular-nums text-sofra-muted">Page {meta.current_page} of {meta.last_page}</span>
          <button type="button" disabled={page >= meta.last_page || state === 'loading'} onClick={() => setPage((value) => value + 1)} className={buttonStyles({ variant: 'secondary' })}>Next</button>
        </nav>}
      </section>
    </main>
  )
}
