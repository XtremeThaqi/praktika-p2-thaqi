import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { centeredScrollLeft } from '../lib/menu-navigation'
import { publicMenu, type PublicBranchSummary, type PublicPage } from '../lib/public-menu'
import {
  emptyFilters,
  filtersToApiParams,
  filtersToParams,
  hasNarrowingFilters,
  noResultsMessage,
  readFilters,
  resultsLabel,
  showCityFilter,
  SORT_LABELS,
  withFilter,
  type DiscoveryFilters,
  type DiscoverySort,
  type FilterOptions,
} from '../lib/discovery-filters'
import { EmptyState } from '../components/ui/EmptyState'
import { buttonStyles } from '../components/ui/buttonStyles'
import { RestaurantCard, RestaurantCardSkeleton } from '../components/RestaurantCard'

type LoadState = 'loading' | 'ready' | 'error'

const pageSize = 12
const noOptions: FilterOptions = { categories: [], cities: [] }

const chip = 'inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-sofra-sm border px-3.5 text-sm font-semibold transition-colors duration-200'
const chipIdle = 'border-sofra-line bg-sofra-field text-sofra-ink hover:border-sofra-teal'
const chipActive = 'border-sofra-teal bg-sofra-teal text-sofra-on-teal'
const select = 'min-h-11 rounded-sofra-sm border border-sofra-field-border bg-sofra-field py-2 pl-3 pr-8 text-sm font-semibold text-sofra-ink transition-colors duration-200 hover:border-sofra-teal'

/**
 * "Open now" and the restaurant types as one row of chips: a thumb's reach,
 * never more than one line tall on a phone. "Open now" is a separate toggle
 * that combines with any type, so it sits apart, before a divider.
 */
function CategoryChips({ options, selected, loading, onSelect, openNow, onToggleOpenNow }: {
  options: FilterOptions['categories']
  selected: string
  loading: boolean
  onSelect: (slug: string) => void
  openNow: boolean
  onToggleOpenNow: () => void
}) {
  const rowRef = useRef<HTMLDivElement>(null)

  // On a phone the row scrolls sideways; keep the chosen type in view, including on a shared link.
  useEffect(() => {
    const row = rowRef.current
    const chip = row?.querySelector<HTMLElement>('[role="group"] [aria-pressed="true"]')
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return
    row.scrollTo({ left: centeredScrollLeft(chip.offsetLeft, chip.clientWidth, row.clientWidth), behavior: 'auto' })
  }, [selected, options.length])

  if (options.length === 0) {
    return loading
      ? <div aria-hidden="true" className="flex gap-2">{[16, 24, 20, 18].map((width) => <span key={width} style={{ width: `${width / 4}rem` }} className="h-11 shrink-0 rounded-sofra-sm bg-sofra-sand/70 motion-reduce:animate-none animate-pulse" />)}</div>
      : null
  }
  return (
    <div ref={rowRef} className="no-scrollbar relative -mx-5 flex items-start gap-2 overflow-x-auto px-5 py-0.5 sm:-mx-8 sm:px-8 lg:mx-0 lg:overflow-visible lg:px-0">
      {/* Its own pressed look (green, like every open state) so it never reads as one of the type choices next to it. */}
      <button type="button" aria-pressed={openNow} onClick={onToggleOpenNow} className={`${chip} ${openNow ? 'border-sofra-success bg-sofra-success-soft text-sofra-success ring-1 ring-inset ring-sofra-success' : chipIdle}`}>
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-sofra-success" />
        Open now
      </button>
      <span aria-hidden="true" className="my-2 w-px shrink-0 self-stretch bg-sofra-line" />
      <div role="group" aria-label="Restaurant type" className="flex shrink-0 gap-2 lg:min-w-0 lg:shrink lg:flex-wrap">
      <button type="button" aria-pressed={selected === ''} onClick={() => onSelect('')} className={`${chip} ${selected === '' ? chipActive : chipIdle}`}>All</button>
      {options.map((option) => {
        const active = option.slug === selected
        const empty = option.count === 0 && !active
        return <button
          key={option.slug}
          type="button"
          aria-pressed={active}
          disabled={empty}
          onClick={() => onSelect(active ? '' : option.slug)}
          className={`${chip} ${active ? chipActive : chipIdle} disabled:cursor-not-allowed disabled:border-sofra-line disabled:bg-transparent disabled:text-sofra-muted`}
        >
          {option.name}
          <span className={`text-xs tabular-nums ${active ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{option.count}</span>
        </button>
      })}
      </div>
    </div>
  )
}

export function PublicMenusPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => readFilters(searchParams), [searchParams])
  const [search, setSearch] = useState(filters.search)
  const [branches, setBranches] = useState<PublicBranchSummary[]>([])
  const [meta, setMeta] = useState<PublicPage<PublicBranchSummary>['meta']>({ current_page: 1, last_page: 1, total: 0 })
  const [options, setOptions] = useState<FilterOptions>(noOptions)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const resultsRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = 'Restaurant menus | Sofra'
  }, [])

  /** The URL holds the filters. Typing replaces the entry; a chosen filter or page adds one, so Back undoes it. */
  const apply = useCallback((next: DiscoveryFilters, mode: 'push' | 'replace' = 'push') => {
    setSearchParams(filtersToParams(next), { replace: mode === 'replace' })
  }, [setSearchParams])

  // Follow the URL when it changes from outside the box, such as Back or the home page search.
  const lastUrlSearch = useRef(filters.search)
  useEffect(() => {
    if (filters.search === lastUrlSearch.current) return
    lastUrlSearch.current = filters.search
    // oxlint-disable-next-line react/set-state-in-effect -- the URL changed from outside the search box.
    setSearch(filters.search)
  }, [filters.search])

  // Debounced search: write what was typed to the URL after a short pause.
  useEffect(() => {
    const next = search.trim().slice(0, 100)
    if (next === filters.search) return
    const timer = window.setTimeout(() => {
      lastUrlSearch.current = next
      apply(withFilter(filters, { search: next }), 'replace')
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, filters, apply])

  const apiQuery = filtersToApiParams(filters, pageSize).toString()
  useEffect(() => {
    const controller = new AbortController()
    // A changed filter or page starts a new request; show the loading state until it settles.
    // oxlint-disable-next-line react/set-state-in-effect
    setState('loading')
    setError('')
    publicMenu.branches(new URLSearchParams(apiQuery), controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        if (result.data.length === 0 && result.meta.current_page > 1 && result.meta.total > 0) {
          setSearchParams(filtersToParams(withFilter(readFilters(new URLSearchParams(apiQuery)), {})), { replace: true })
          return
        }
        setBranches(result.data)
        setMeta(result.meta)
        setOptions(result.meta.filters ?? noOptions)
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
  }, [apiQuery, attempt, setSearchParams])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = search.trim().slice(0, 100)
    if (next === filters.search) return
    lastUrlSearch.current = next
    apply(withFilter(filters, { search: next }))
  }

  function clearSearch() {
    setSearch('')
    lastUrlSearch.current = ''
    apply(withFilter(filters, { search: '' }))
  }

  function clearAll() {
    setSearch('')
    lastUrlSearch.current = ''
    apply({ ...emptyFilters, sort: filters.sort })
  }

  function goToPage(page: number) {
    apply({ ...filters, page })
    resultsRef.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  const narrowing = hasNarrowingFilters(filters)
  const cityShown = showCityFilter(filters, options)
  const cityOptions = filters.city && !options.cities.some((city) => city.name === filters.city)
    ? [...options.cities, { name: filters.city, count: 0 }]
    : options.cities

  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <section className="border-b border-sofra-line bg-sofra-ivory" aria-labelledby="menus-heading">
        <div className="sofra-container py-8 sm:py-14">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16">
            <div>
              <h1 id="menus-heading" className="font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-teal sm:text-5xl">
                Restaurant menus
              </h1>
              <p className="mt-3 max-w-xl text-base leading-7 text-sofra-muted sm:mt-4">
                Order ahead and collect at the counter. Look around without an account.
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
                  placeholder="Restaurant, dish or city"
                  className="sofra-field pl-10 pr-20"
                />
                {search && <button type="button" onClick={clearSearch} className="absolute right-1.5 top-1/2 min-h-9 -translate-y-1/2 rounded-sofra-sm px-3 text-sm font-semibold text-sofra-muted transition-colors duration-200 hover:text-sofra-paprika-text">Clear</button>}
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="sofra-container py-6 sm:py-10" aria-labelledby="results-heading">
        <CategoryChips options={options.categories} selected={filters.category} loading={state === 'loading'} onSelect={(category) => apply(withFilter(filters, { category }))} openNow={filters.openNow} onToggleOpenNow={() => apply(withFilter(filters, { openNow: !filters.openNow }))} />

        {/* One row on a phone: the count wraps inside its own space. With a city choice too, the controls take a second row. */}
        <div className={`mt-4 flex items-center justify-between gap-x-4 gap-y-3 sm:mt-6 ${cityShown ? 'flex-wrap' : ''}`}>
          <h2 ref={resultsRef} id="results-heading" tabIndex={-1} className={`scroll-mt-28 text-sm font-semibold leading-5 text-sofra-ink outline-none ${cityShown ? '' : 'min-w-0 flex-1'}`} role="status" aria-live="polite">
            {state === 'loading'
              ? 'Finding restaurants...'
              : state === 'error'
                ? 'Restaurants could not be loaded'
                : resultsLabel(meta.total, filters, options)}
          </h2>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {cityShown && <label className="flex items-center gap-2 text-sm text-sofra-muted">
              <span className="sr-only sm:not-sr-only">City</span>
              <select value={filters.city} onChange={(event) => apply(withFilter(filters, { city: event.target.value }))} className={select}>
                <option value="">All cities</option>
                {cityOptions.map((city) => <option key={city.name} value={city.name}>{city.name} ({city.count})</option>)}
              </select>
            </label>}
            <label className="flex items-center gap-2 text-sm text-sofra-muted">
              <span className="sr-only sm:not-sr-only">Sort</span>
              <select value={filters.sort} onChange={(event) => apply(withFilter(filters, { sort: event.target.value as DiscoverySort }))} className={select}>
                {(Object.keys(SORT_LABELS) as DiscoverySort[]).map((sort) => <option key={sort} value={sort}>{SORT_LABELS[sort]}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-4" aria-busy={state === 'loading'}>
          {state === 'loading' && <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => <li key={index}><RestaurantCardSkeleton /></li>)}
          </ul>}

          {state === 'error' && <EmptyState
            title="We couldn’t load the restaurants"
            description={error}
            action={<button type="button" onClick={() => setAttempt((value) => value + 1)} className={buttonStyles({ variant: 'primary' })}>Try again</button>}
          />}

          {state === 'ready' && branches.length === 0 && <EmptyState
            title={narrowing ? 'No matches' : 'No restaurants are taking orders yet'}
            description={noResultsMessage(filters, options)}
            action={narrowing
              ? <button type="button" onClick={clearAll} className={buttonStyles({ variant: 'secondary' })}>{filters.search && !filters.category && !filters.city ? 'Clear search' : 'Clear filters'}</button>
              : <Link to="/" className={buttonStyles({ variant: 'secondary' })}>Back to home</Link>}
          />}

          {state === 'ready' && branches.length > 0 && <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {branches.map((branch) => <li key={branch.id}><RestaurantCard branch={branch} /></li>)}
          </ul>}
        </div>

        {meta.last_page > 1 && state !== 'error' && <nav aria-label="Restaurant pages" className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-sofra-line pt-6">
          <button type="button" disabled={filters.page <= 1 || state === 'loading'} onClick={() => goToPage(Math.max(1, filters.page - 1))} className={buttonStyles({ variant: 'secondary' })}>Previous</button>
          <span className="text-sm tabular-nums text-sofra-muted">Page {meta.current_page} of {meta.last_page}</span>
          <button type="button" disabled={filters.page >= meta.last_page || state === 'loading'} onClick={() => goToPage(filters.page + 1)} className={buttonStyles({ variant: 'secondary' })}>Next</button>
        </nav>}
      </section>
    </main>
  )
}
