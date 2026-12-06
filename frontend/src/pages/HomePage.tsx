import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { buttonStyles } from '../components/ui/buttonStyles'
import { PlateIllustration, ProductMedia } from '../components/ProductMedia'
import { RestaurantRow, RestaurantRowSkeleton } from '../components/RestaurantCard'
import {
  euro,
  publicMenu,
  type PublicBranchSummary,
  type PublicCategory,
  type PublicMenu,
  type PublicProduct,
} from '../lib/public-menu'

type LoadState = 'loading' | 'ready' | 'error'

type FeaturedDish = {
  branch: PublicBranchSummary
  category: PublicCategory
  product: PublicProduct
}

type Discovery = {
  branches: PublicBranchSummary[]
  total: number
  menus: Array<{ branch: PublicBranchSummary; menu: PublicMenu }>
}

const emptyDiscovery: Discovery = { branches: [], total: 0, menus: [] }

/** One dish per branch, preferring a dish that has a real photo. */
function featuredFromMenus(menus: Discovery['menus']): FeaturedDish[] {
  const picks: FeaturedDish[] = []
  for (const { branch, menu } of menus) {
    const entries = menu.categories.flatMap((category) => category.products.map((product) => ({ branch, category, product })))
    const pick = entries.find((entry) => entry.product.image_url) ?? entries[0]
    if (pick) picks.push(pick)
    if (picks.length === 4) break
  }
  return picks
}

function DishCard({ dish }: { dish: FeaturedDish }) {
  return (
    <Link
      to={`/menu/${dish.branch.id}#menu-product-${dish.product.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field shadow-sofra-sm transition-colors duration-200 hover:border-sofra-teal"
    >
      <ProductMedia imageUrl={dish.product.image_url} name={dish.product.name} className="aspect-[16/10] w-full sm:aspect-[4/3]" />
      <span className="flex flex-1 flex-col p-4 sm:p-5">
        <span className="text-sm text-sofra-muted">{dish.category.name}</span>
        <span className="mt-1 block font-display text-xl leading-snug text-sofra-teal transition-colors duration-200 group-hover:text-sofra-paprika-text">{dish.product.name}</span>
        <span className="mt-1 block text-sm text-sofra-ink">{dish.branch.restaurant.name} · {dish.branch.name}</span>
        <span aria-hidden="true" className="block min-h-4 flex-1" />
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-base font-semibold tabular-nums text-sofra-ink">{euro(dish.product.price_cents)}</span>
          <span className="text-sm font-semibold text-sofra-paprika-text">View dish <span aria-hidden="true">→</span></span>
        </span>
      </span>
    </Link>
  )
}

function DishCardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field motion-reduce:animate-none animate-pulse">
      <span className="block aspect-[16/10] w-full bg-sofra-sand sm:aspect-[4/3]" />
      <span className="block p-5">
        <span className="block h-3 w-1/3 rounded-sofra-sm bg-sofra-sand" />
        <span className="mt-3 block h-6 w-3/4 rounded-sofra-sm bg-sofra-sand" />
        <span className="mt-2 block h-4 w-1/2 rounded-sofra-sm bg-sofra-sand/70" />
        <span className="mt-6 block h-4 w-1/4 rounded-sofra-sm bg-sofra-sand" />
      </span>
    </div>
  )
}

function StepIcon({ step }: { step: 'browse' | 'order' | 'collect' }) {
  const paths = {
    browse: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
    order: <><path d="M5 7h14l-1.4 11.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8Z" /><path d="M9 7a3 3 0 0 1 6 0" /></>,
    collect: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 2.5" /></>,
  }
  return (
    <span aria-hidden="true" className="inline-flex h-11 w-11 items-center justify-center rounded-sofra bg-sofra-saffron text-sofra-ink">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[step]}</svg>
    </span>
  )
}

/**
 * On phones the dishes sit in a swipeable row (the next card peeks in), so the
 * section stays one screen tall instead of three. From 640px it is a grid.
 */
const dishRail = 'no-scrollbar -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-1 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3'
const dishRailItem = 'w-[78%] max-w-xs shrink-0 snap-start sm:w-auto sm:max-w-none'

const steps = [
  {
    icon: 'browse' as const,
    title: 'Choose a restaurant',
    body: 'Look through the menus and prices. You don’t need an account to browse.',
  },
  {
    icon: 'order' as const,
    title: 'Order ahead',
    body: 'Add dishes from one restaurant, then pick “as soon as possible” or a pickup time that suits you.',
  },
  {
    icon: 'collect' as const,
    title: 'Collect and pay at the counter',
    body: 'Follow your order as it’s prepared. Show your pickup code at the counter and pay when you collect.',
  },
]

export function HomePage() {
  const [discovery, setDiscovery] = useState<Discovery>(emptyDiscovery)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const { hash } = useLocation()
  const navigate = useNavigate()

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    document.title = 'Sofra · Order ahead, pick up at the counter'
  }, [])

  useEffect(() => {
    if (!hash) return
    const id = decodeURIComponent(hash.slice(1))
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [hash])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ page: '1', per_page: '6' })
    // A retry or first load starts a fresh request; the sections show a skeleton until it settles.
    // oxlint-disable-next-line react/set-state-in-effect
    setState('loading')
    setError('')

    publicMenu.branches(params, controller.signal)
      .then(async (result) => {
        if (controller.signal.aborted) return
        const picks = result.data.slice(0, 4)
        const settled = await Promise.allSettled(picks.map(async (branch) => ({
          branch,
          menu: await publicMenu.menu(branch.id, controller.signal),
        })))
        if (controller.signal.aborted) return
        const menus = settled.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : [])
        setDiscovery({ branches: result.data, total: result.meta.total, menus })
        setState('ready')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setState('error')
        setError(cause instanceof Error ? cause.message : 'The restaurants could not be loaded.')
      })

    return () => controller.abort()
  }, [attempt])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = search.trim().slice(0, 100)
    navigate(term ? `/menu?${new URLSearchParams({ search: term }).toString()}` : '/menu')
  }

  const featured = featuredFromMenus(discovery.menus)
  const spotlight = featured[0] ?? null
  const moreDishes = featured.slice(1)
  const total = discovery.total

  return (
    <main id="site-main" tabIndex={-1} className="flex-1 outline-none">
      <section className="border-b border-sofra-line bg-sofra-ivory" aria-labelledby="home-heading">
        <div className="sofra-container grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16 lg:py-20">
          <div className="sofra-rise max-w-2xl">
            <h1 id="home-heading" className="font-display text-[2.6rem] leading-[1] tracking-[-0.03em] text-sofra-teal sm:text-6xl xl:text-7xl">
              Lipjan’s kitchens, <span className="text-sofra-paprika-text">one table.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-sofra-muted sm:text-lg sm:leading-8">
              Order ahead from local restaurants and collect your meal at the counter, hot and ready. Pay when you pick it up.
            </p>
            <form role="search" onSubmit={submitSearch} className="mt-8 max-w-xl">
              <label htmlFor="home-search" className="sofra-label">Find a restaurant</label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <svg viewBox="0 0 20 20" aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sofra-muted" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <circle cx="9" cy="9" r="5.5" />
                    <path d="m13.5 13.5 3.5 3.5" strokeLinecap="round" />
                  </svg>
                  <input
                    id="home-search"
                    type="search"
                    maxLength={100}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Restaurant, dish or city"
                    aria-describedby="home-search-hint"
                    className="sofra-field min-h-12 pl-10"
                  />
                </div>
                <button type="submit" className={buttonStyles({ size: 'lg' })}>Search</button>
              </div>
              <p id="home-search-hint" className="mt-2 text-xs leading-5 text-sofra-muted">Search by restaurant, dish or city.</p>
            </form>
            <p className="mt-5 text-sm text-sofra-muted">
              Or <Link to="/menu" className="sofra-link">{state === 'ready' && total > 0 ? `see all ${total} ${total === 1 ? 'restaurant' : 'restaurants'}` : 'see all restaurants'}</Link>
            </p>
          </div>

          <div className="sofra-rise">
            {state === 'loading' && <div aria-hidden="true" className="overflow-hidden rounded-sofra-lg bg-sofra-teal shadow-sofra-lg motion-reduce:animate-none animate-pulse">
              <span className="block aspect-[4/3] w-full bg-sofra-on-teal/10" />
              <span className="block p-6">
                <span className="block h-7 w-2/3 rounded-sofra-sm bg-sofra-on-teal/15" />
                <span className="mt-3 block h-4 w-1/2 rounded-sofra-sm bg-sofra-on-teal/10" />
              </span>
            </div>}

            {state === 'error' && <div className="sofra-on-dark rounded-sofra-lg bg-sofra-teal p-6 text-sofra-on-teal shadow-sofra-lg sm:p-8">
              <h2 className="font-display text-2xl leading-tight">We couldn’t load today’s dishes</h2>
              <p className="mt-2 text-sm leading-6 text-sofra-on-teal-muted">{error}</p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Button variant="inverse" size="sm" onClick={retry}>Try again</Button>
                <Link to="/menu" className={buttonStyles({ variant: 'outlineInverse', size: 'sm' })}>See restaurants</Link>
              </div>
            </div>}

            {state === 'ready' && spotlight && <Link
              to={`/menu/${spotlight.branch.id}#menu-product-${spotlight.product.id}`}
              className="sofra-on-dark group block overflow-hidden rounded-sofra-lg bg-sofra-teal text-sofra-on-teal shadow-sofra-lg"
            >
              {spotlight.product.image_url
                ? <ProductMedia imageUrl={spotlight.product.image_url} name={spotlight.product.name} eager className="aspect-[4/3] w-full" />
                : <span aria-hidden="true" className="flex items-center justify-center bg-sofra-sand px-6 py-8"><PlateIllustration className="h-24 w-auto sm:h-28" /></span>}
              <span className="block p-6 sm:p-7">
                <span className="flex items-start justify-between gap-4">
                  <span className="min-w-0">
                    <span className="block text-sm text-sofra-on-teal-muted">On the menu at {spotlight.branch.restaurant.name}</span>
                    <span className="mt-1 block font-display text-2xl leading-tight sm:text-3xl">{spotlight.product.name}</span>
                  </span>
                  <span className="shrink-0 font-display text-2xl tabular-nums">{euro(spotlight.product.price_cents)}</span>
                </span>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-sofra-on-teal underline decoration-sofra-on-teal-muted/60 underline-offset-4 transition-colors duration-200 group-hover:decoration-sofra-on-teal">
                  See it on the menu <span aria-hidden="true">→</span>
                </span>
              </span>
            </Link>}

            {state === 'ready' && !spotlight && <div className="sofra-on-dark rounded-sofra-lg bg-sofra-teal p-6 text-sofra-on-teal shadow-sofra-lg sm:p-8">
              <h2 className="font-display text-2xl leading-tight">The table is being set</h2>
              <p className="mt-2 text-sm leading-6 text-sofra-on-teal-muted">Restaurants appear here as soon as they have dishes available to order.</p>
            </div>}
          </div>
        </div>
      </section>

      <section className="sofra-container py-14 sm:py-20" aria-labelledby="restaurants-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id="restaurants-heading" className="font-display text-3xl leading-tight tracking-[-0.02em] text-sofra-teal sm:text-4xl">Restaurants on Sofra</h2>
          {state === 'ready' && total > discovery.branches.length && <Link to="/menu" className="sofra-link text-sm">
            See all {total} restaurants
          </Link>}
        </div>

        <div className="mt-6 sm:mt-8">
          {state === 'loading' && <>
            <p className="sr-only" role="status">Loading restaurants...</p>
            <div className="grid divide-y divide-sofra-line overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field shadow-sofra-sm lg:grid-cols-2 lg:divide-y-0">
              {Array.from({ length: 4 }, (_, index) => <RestaurantRowSkeleton key={index} />)}
            </div>
          </>}

          {state === 'error' && <div role="alert" className="rounded-sofra border border-sofra-line bg-sofra-field p-6 sm:p-8">
            <h3 className="font-display text-2xl text-sofra-teal">We couldn’t load the restaurants</h3>
            <p className="mt-2 max-w-lg text-sm leading-6 text-sofra-muted">{error}</p>
            <Button className="mt-5" size="sm" onClick={retry}>Try again</Button>
          </div>}

          {state === 'ready' && discovery.branches.length === 0 && <div className="rounded-sofra border border-dashed border-sofra-line-strong bg-sofra-field p-8 sm:p-10">
            <h3 className="font-display text-2xl text-sofra-teal">No restaurants are taking orders yet</h3>
            <p className="mt-2 max-w-md text-sm leading-6 text-sofra-muted">Restaurants appear here once they have dishes available to order.</p>
            <Button className="mt-5" size="sm" variant="secondary" onClick={retry}>Check again</Button>
          </div>}

          {state === 'ready' && discovery.branches.length > 0 && <ul className="grid overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field shadow-sofra-sm lg:grid-cols-2">
            {discovery.branches.map((branch, index) => <li key={branch.id} className={`border-sofra-line ${index > 0 ? 'border-t' : ''} ${index === 1 ? 'lg:border-t-0' : ''} ${index % 2 === 1 ? 'lg:border-l' : ''}`}><RestaurantRow branch={branch} /></li>)}
          </ul>}
        </div>
      </section>

      {(state === 'loading' || moreDishes.length > 0) && <section className="border-y border-sofra-line bg-sofra-sand/60" aria-labelledby="dishes-heading">
        <div className="sofra-container py-14 sm:py-20">
          <h2 id="dishes-heading" className="font-display text-3xl leading-tight tracking-[-0.02em] text-sofra-teal sm:text-4xl">On the menus now</h2>
          <div className="mt-6 sm:mt-8">
            {state === 'loading' && <>
              <p className="sr-only" role="status">Loading dishes...</p>
              <div className={dishRail}>
                {Array.from({ length: 3 }, (_, index) => <div key={index} className={dishRailItem}><DishCardSkeleton /></div>)}
              </div>
            </>}
            {state === 'ready' && <ul className={dishRail}>
              {moreDishes.map((dish) => <li key={`${dish.branch.id}-${dish.product.id}`} className={dishRailItem}><DishCard dish={dish} /></li>)}
            </ul>}
          </div>
        </div>
      </section>}

      <section id="how-it-works" className="sofra-on-dark scroll-mt-24 bg-sofra-teal text-sofra-on-teal" aria-labelledby="how-heading">
        <div className="sofra-container py-14 sm:py-20">
          <h2 id="how-heading" className="max-w-xl font-display text-3xl leading-tight tracking-[-0.02em] sm:text-4xl">How pickup works</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
            {steps.map((step) => (
              <li key={step.title}>
                <StepIcon step={step.icon} />
                <h3 className="mt-4 font-display text-xl leading-snug">{step.title}</h3>
                <p className="mt-2 max-w-sm text-sm leading-6 text-sofra-on-teal-muted">{step.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link to="/menu" className={buttonStyles({ size: 'lg' })}>Find a restaurant</Link>
            <Link to="/register" className={buttonStyles({ variant: 'outlineInverse', size: 'lg' })}>Create an account</Link>
          </div>
        </div>
      </section>
    </main>
  )
}
