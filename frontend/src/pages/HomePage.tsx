import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { buttonStyles } from '../components/ui/buttonStyles'
import { ProductMedia } from '../components/ProductMedia'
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

function featuredFromMenus(menus: Discovery['menus']): FeaturedDish[] {
  const seen = new Set<string>()
  const picks: FeaturedDish[] = []
  for (const { branch, menu } of menus) {
    for (const category of menu.categories) {
      const product = category.products.find((item) => !seen.has(`${branch.restaurant.id}:${item.name.toLocaleLowerCase()}`))
      if (!product) continue
      seen.add(`${branch.restaurant.id}:${product.name.toLocaleLowerCase()}`)
      picks.push({ branch, category, product })
      break
    }
    if (picks.length === 4) break
  }
  return picks
}

function MenuIndexSkeleton() {
  return <div aria-hidden="true" className="border-t border-sofra-line">
    {Array.from({ length: 4 }, (_, index) => (
      <div key={index} className="grid grid-cols-[2rem_1fr_auto] items-baseline gap-4 border-b border-sofra-line py-6 motion-reduce:animate-none animate-pulse">
        <span className="h-3 w-5 rounded-sofra bg-sofra-sand" />
        <span>
          <span className="block h-7 w-2/3 rounded-sofra bg-sofra-sand" />
          <span className="mt-2 block h-3 w-1/3 rounded-sofra bg-sofra-sand/70" />
        </span>
        <span className="h-3 w-16 rounded-sofra bg-sofra-sand/70" />
      </div>
    ))}
  </div>
}

function FeaturedSkeleton() {
  return <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
    <div className="h-80 border border-sofra-line bg-sofra-paper p-7 motion-reduce:animate-none animate-pulse sm:p-9">
      <span className="block h-3 w-24 rounded-sofra bg-sofra-sand" />
      <span className="mt-12 block h-12 w-3/4 rounded-sofra bg-sofra-sand" />
      <span className="mt-4 block h-4 w-1/2 rounded-sofra bg-sofra-sand/70" />
      <span className="mt-16 block h-3 w-full rounded-sofra bg-sofra-sand/60" />
    </div>
    <div className="grid gap-6">
      {Array.from({ length: 2 }, (_, index) => <div key={index} className="h-36 border border-sofra-line bg-sofra-paper p-6 motion-reduce:animate-none animate-pulse">
        <span className="block h-3 w-20 rounded-sofra bg-sofra-sand" />
        <span className="mt-6 block h-6 w-2/3 rounded-sofra bg-sofra-sand" />
      </div>)}
    </div>
  </div>
}

const howItWorks = [
  {
    title: 'Browse the menus',
    body: 'Published menus are open to everyone. Compare restaurants and branches without creating an account.',
  },
  {
    title: 'Build one branch’s order',
    body: 'Choose dishes, options and notes. A pickup cart holds dishes from a single branch at a time.',
  },
  {
    title: 'Sign in and pick a time',
    body: 'Review live prices, then choose ASAP or a scheduled pickup slot. Totals are checked again before you order.',
  },
  {
    title: 'Collect at the counter',
    body: 'Show your pickup code at the branch. Staff verify it, record payment and hand over your order.',
  },
]

export function HomePage() {
  const [discovery, setDiscovery] = useState<Discovery>(emptyDiscovery)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const { hash } = useLocation()

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    document.title = 'Sofra · Restaurant pickup ordering'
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
        setError(cause instanceof Error ? cause.message : 'The menus could not be loaded.')
      })

    return () => controller.abort()
  }, [attempt])

  const featured = featuredFromMenus(discovery.menus)
  const spotlight = featured[0] ?? null
  const supporting = featured.slice(1, 3)
  const totalMenus = discovery.total

  return (
    <main id="site-main" tabIndex={-1} className="flex-1 outline-none">
      <section className="relative overflow-hidden border-b border-sofra-line bg-sofra-ivory">
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/3 border-l border-sofra-line/70 lg:block" aria-hidden="true" />
        <div className="sofra-container relative grid items-stretch gap-10 py-14 sm:py-18 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14 lg:py-24">
          <div className="sofra-rise flex max-w-2xl flex-col justify-center">
            <p className="sofra-eyebrow flex items-center gap-3 text-sofra-burgundy">
              <span className="h-px w-8 bg-sofra-burgundy" aria-hidden="true" />
              Sofra · restaurant pickup
            </p>
            <h1 className="mt-6 font-display text-[3.15rem] leading-[0.94] tracking-[-0.035em] text-sofra-teal sm:text-7xl xl:text-[5.6rem]">
              The table is set.<br />
              <span className="text-sofra-burgundy">Dinner is yours.</span>
            </h1>
            <p className="mt-7 max-w-xl text-base leading-8 text-sofra-muted sm:text-lg">
              Browse published menus from local kitchens, choose your dishes and collect them at the counter — with prices checked live before you order.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link to="/menu" className={buttonStyles({ size: 'lg' })}>
                Explore menus <span aria-hidden="true">→</span>
              </Link>
              <a href="#how-it-works" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>
                How pickup works
              </a>
            </div>
            <dl className="mt-12 grid max-w-xl grid-cols-1 gap-4 border-t border-sofra-line pt-6 text-sm sm:grid-cols-3">
              <div>
                <dt className="sofra-eyebrow text-sofra-muted">Browse</dt>
                <dd className="mt-2 font-medium text-sofra-ink">No account needed</dd>
              </div>
              <div>
                <dt className="sofra-eyebrow text-sofra-muted">Order</dt>
                <dd className="mt-2 font-medium text-sofra-ink">One branch per cart</dd>
              </div>
              <div>
                <dt className="sofra-eyebrow text-sofra-muted">Collect</dt>
                <dd className="mt-2 font-medium text-sofra-ink">ASAP or scheduled</dd>
              </div>
            </dl>
          </div>

          <div className="sofra-rise relative flex">
            <div className="pointer-events-none absolute -left-5 top-10 hidden h-28 w-px bg-sofra-burgundy lg:block" aria-hidden="true" />
            <div className="relative flex w-full flex-col border border-sofra-teal/15 bg-sofra-teal p-6 text-sofra-ivory shadow-sofra sm:p-8 lg:ml-5">
              <div className="flex items-center justify-between gap-4 border-b border-sofra-ivory/15 pb-4">
                <span className="sofra-eyebrow text-sofra-ivory/60">From the pass</span>
                <span className="text-xs tabular-nums text-sofra-ivory/40">01</span>
              </div>

              {state === 'loading' && <div aria-hidden="true" className="mt-8 flex flex-1 flex-col motion-reduce:animate-none animate-pulse">
                <span className="block h-3 w-24 rounded-sofra bg-sofra-ivory/15" />
                <span className="mt-8 block h-10 w-4/5 rounded-sofra bg-sofra-ivory/15" />
                <span className="mt-3 block h-10 w-2/3 rounded-sofra bg-sofra-ivory/10" />
                <span className="mt-6 block h-3 w-1/2 rounded-sofra bg-sofra-ivory/10" />
                <span className="mt-auto block h-px w-full bg-sofra-ivory/15" />
              </div>}

              {state === 'error' && <div className="mt-8 flex flex-1 flex-col">
                <p className="sofra-eyebrow text-sofra-ivory/50">Live menu preview</p>
                <h2 className="mt-4 font-display text-3xl leading-tight text-sofra-ivory">The kitchen preview is unavailable.</h2>
                <p className="mt-3 text-sm leading-6 text-sofra-ivory/65">{error}</p>
                <div className="mt-auto flex flex-wrap gap-2 border-t border-sofra-ivory/15 pt-5">
                  <Button variant="inverse" size="sm" onClick={retry}>Try again</Button>
                  <Link to="/menu" className={buttonStyles({ variant: 'outlineInverse', size: 'sm' })}>Browse menus</Link>
                </div>
              </div>}

              {state === 'ready' && spotlight && (
                <Link
                  to={`/menu/${spotlight.branch.id}#menu-product-${spotlight.product.id}`}
                  className="group mt-6 flex flex-1 flex-col text-sofra-ivory"
                >
                  {spotlight.product.image_url && <div className="overflow-hidden border border-sofra-ivory/10">
                    <ProductMedia
                      imageUrl={spotlight.product.image_url}
                      name={spotlight.product.name}
                      className="aspect-[16/10] w-full object-cover"
                    />
                  </div>}
                  <div className="relative mt-6 flex flex-1 flex-col">
                    <div className="relative flex items-start justify-between gap-6">
                      <h2 className="max-w-xs font-display text-3xl leading-[1.05] text-sofra-ivory sm:text-4xl">{spotlight.product.name}</h2>
                      <span className="shrink-0 font-display text-2xl tabular-nums text-sofra-ivory">{euro(spotlight.product.price_cents)}</span>
                    </div>
                    <p className="mt-3 text-sm text-sofra-ivory/70">{spotlight.branch.restaurant.name} · {spotlight.branch.name}</p>
                    <p className="mt-1 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-sofra-ivory/45">{spotlight.category.name}</p>
                    <div className="mt-auto flex items-end justify-between gap-4 border-t border-sofra-ivory/15 pt-5">
                      <span className="text-xs text-sofra-ivory/55">
                        {spotlight.product.prep_minutes > 0 ? `About ${spotlight.product.prep_minutes} min to prepare` : 'Published by the branch'}
                      </span>
                      <span className="text-sm font-semibold text-sofra-ivory transition-colors duration-200 group-hover:text-sofra-ivory-deep">
                        View on menu <span aria-hidden="true">→</span>
                      </span>
                    </div>
                  </div>
                </Link>
              )}

              {state === 'ready' && !spotlight && (
                <div className="mt-8 flex flex-1 flex-col">
                  <p className="sofra-eyebrow text-sofra-ivory/50">Live menu preview</p>
                  <h2 className="mt-4 font-display text-3xl leading-tight text-sofra-ivory">The menus are being prepared.</h2>
                  <p className="mt-3 text-sm leading-6 text-sofra-ivory/65">No dishes are published for preview right now. Browse the menus again shortly.</p>
                  <div className="mt-auto border-t border-sofra-ivory/15 pt-5">
                    <Link to="/menu" className={buttonStyles({ variant: 'inverse', size: 'sm' })}>Browse menus</Link>
                  </div>
                </div>
              )}

              <p className="mt-6 border-t border-sofra-ivory/15 pt-4 text-[0.68rem] leading-5 text-sofra-ivory/45">
                Prices are shown exactly as published by each branch.
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="border-b border-sofra-line bg-sofra-paper">
        <div className="sofra-container grid gap-3 py-4 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-sofra-muted sm:grid-cols-3">
          <span>01 — Browse without an account</span>
          <span>02 — One branch per pickup cart</span>
          <span>03 — Prices rechecked before ordering</span>
        </div>
      </div>

      <section className="sofra-container py-16 sm:py-24" aria-labelledby="discover-heading">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="sofra-eyebrow text-sofra-burgundy">Discover</p>
            <h2 id="discover-heading" className="mt-4 font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-teal sm:text-5xl">
              Find your kitchen.
            </h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-sofra-muted sm:text-base">
              Choose a restaurant, compare its branches and open the menu. Only branches with dishes available to order are published here.
            </p>
            <Link to="/menu" className={buttonStyles({ variant: 'secondary', className: 'mt-7' })}>
              {totalMenus > 0 ? `All ${totalMenus} published ${totalMenus === 1 ? 'menu' : 'menus'}` : 'All published menus'}
            </Link>
          </div>

          <div>
            {state === 'loading' && <>
              <p className="sr-only" role="status">Loading published menus…</p>
              <MenuIndexSkeleton />
            </>}

            {state === 'error' && <div role="alert" className="border border-sofra-line bg-sofra-ivory p-6 sm:p-8">
              <p className="sofra-eyebrow text-sofra-burgundy">Connection problem</p>
              <h3 className="mt-3 font-display text-2xl text-sofra-teal">We couldn’t load the menus.</h3>
              <p className="mt-2 max-w-lg text-sm leading-6 text-sofra-muted">{error}</p>
              <Button className="mt-5" size="sm" onClick={retry}>Try again</Button>
            </div>}

            {state === 'ready' && discovery.branches.length === 0 && <div className="border border-sofra-line bg-sofra-ivory p-8 sm:p-10">
              <h3 className="font-display text-3xl text-sofra-teal">The tables are still being set.</h3>
              <p className="mt-3 max-w-md text-sm leading-6 text-sofra-muted">
                Published menus will appear here once a restaurant branch has available dishes to show.
              </p>
              <Button className="mt-5" size="sm" variant="secondary" onClick={retry}>Check again</Button>
            </div>}

            {state === 'ready' && discovery.branches.length > 0 && <ol className="border-t border-sofra-line">
              {discovery.branches.slice(0, 5).map((branch, index) => (
                <li key={branch.id} className="border-b border-sofra-line">
                  <Link
                    to={`/menu/${branch.id}`}
                    className="group grid grid-cols-[1.75rem_1fr] items-baseline gap-x-3 gap-y-2 py-5 sm:grid-cols-[2rem_1fr_auto] sm:gap-4 sm:py-6"
                  >
                    <span className="text-xs tabular-nums text-sofra-muted">{String(index + 1).padStart(2, '0')}</span>
                    <span className="min-w-0">
                      <span className="block font-display text-2xl leading-tight text-sofra-teal transition-colors duration-200 group-hover:text-sofra-burgundy sm:text-3xl">
                        {branch.restaurant.name}
                      </span>
                      <span className="mt-1 block text-sm text-sofra-muted">
                        {branch.name} · {branch.city}
                      </span>
                    </span>
                    <span className="col-start-2 flex items-baseline justify-between gap-4 sm:col-start-3 sm:block sm:text-right">
                      <span className="block text-sm tabular-nums text-sofra-ink">
                        {branch.available_products_count} {branch.available_products_count === 1 ? 'dish' : 'dishes'}
                      </span>
                      <span className="mt-1 block text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-sofra-muted transition-colors duration-200 group-hover:text-sofra-burgundy">
                        Open menu <span aria-hidden="true">→</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>}
          </div>
        </div>
      </section>

      <section className="border-y border-sofra-line bg-sofra-sand/45" aria-labelledby="featured-heading">
        <div className="sofra-container py-16 sm:py-24">
          <div className="flex flex-col gap-5 border-b border-sofra-line pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="sofra-eyebrow text-sofra-burgundy">From the menus</p>
              <h2 id="featured-heading" className="mt-4 max-w-2xl font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-teal sm:text-5xl">
                Dishes worth the trip.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-sofra-muted sm:text-right">
              A live selection from current menus. Each price is exactly what the branch publishes.
            </p>
          </div>

          <div className="mt-10">
            {state === 'loading' && <>
              <p className="sr-only" role="status">Loading featured dishes…</p>
              <FeaturedSkeleton />
            </>}

            {state === 'error' && <div role="alert" className="border border-sofra-line bg-sofra-paper p-6 sm:p-8">
              <p className="text-sm leading-6 text-sofra-muted">Featured dishes could not be loaded because the menu request failed.</p>
              <Button className="mt-4" size="sm" variant="secondary" onClick={retry}>Try again</Button>
            </div>}

            {state === 'ready' && featured.length === 0 && <div className="border border-sofra-line bg-sofra-paper p-8 sm:p-10">
              <h3 className="font-display text-3xl text-sofra-teal">The pass is quiet for now.</h3>
              <p className="mt-3 max-w-md text-sm leading-6 text-sofra-muted">
                No featured dishes are available from the published menus right now. Open the menus to see what each branch has.
              </p>
              <Link to="/menu" className={buttonStyles({ variant: 'secondary', className: 'mt-5' })}>Browse menus</Link>
            </div>}

            {state === 'ready' && spotlight && <div className={`grid gap-6 ${supporting.length > 0 ? 'lg:grid-cols-[1.15fr_0.85fr]' : ''}`}>
              <Link
                to={`/menu/${spotlight.branch.id}#menu-product-${spotlight.product.id}`}
                className="group flex h-full flex-col border border-sofra-line bg-sofra-paper p-6 transition-colors duration-200 hover:border-sofra-teal sm:p-9"
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="sofra-eyebrow text-sofra-burgundy">{spotlight.category.name}</span>
                  <span className="text-xs tabular-nums text-sofra-muted">
                    {spotlight.product.prep_minutes > 0 ? `${spotlight.product.prep_minutes} min` : 'From the menu'}
                  </span>
                </div>
                {spotlight.product.image_url && <div className="mt-7 overflow-hidden border border-sofra-line">
                  <ProductMedia imageUrl={spotlight.product.image_url} name={spotlight.product.name} className="aspect-[16/9] w-full object-cover" />
                </div>}
                <div className="mt-8 flex flex-1 flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                    <h3 className="max-w-xl font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-teal sm:text-5xl">{spotlight.product.name}</h3>
                    <span className="font-display text-3xl tabular-nums text-sofra-burgundy sm:text-4xl">{euro(spotlight.product.price_cents)}</span>
                  </div>
                  {spotlight.product.description && <p className="mt-4 max-w-xl text-sm leading-7 text-sofra-muted">{spotlight.product.description}</p>}
                  <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-sofra-line pt-5 text-sm">
                    <span className="text-sofra-muted">{spotlight.branch.restaurant.name} · {spotlight.branch.name}</span>
                    <span className="font-semibold text-sofra-teal transition-colors duration-200 group-hover:text-sofra-burgundy">View on menu <span aria-hidden="true">→</span></span>
                  </div>
                </div>
              </Link>

              {supporting.length > 0 && <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
                {supporting.map((dish) => <Link
                  key={`${dish.branch.id}-${dish.product.id}`}
                  to={`/menu/${dish.branch.id}#menu-product-${dish.product.id}`}
                  className="group flex h-full flex-col border border-sofra-line bg-sofra-paper p-6 transition-colors duration-200 hover:border-sofra-teal"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="sofra-eyebrow text-sofra-muted">{dish.category.name}</span>
                    <span className="shrink-0 font-display text-2xl tabular-nums text-sofra-burgundy">{euro(dish.product.price_cents)}</span>
                  </div>
                  <h3 className="mt-5 font-display text-2xl leading-tight text-sofra-teal transition-colors duration-200 group-hover:text-sofra-burgundy">{dish.product.name}</h3>
                  <p className="mt-2 text-sm text-sofra-muted">{dish.branch.restaurant.name} · {dish.branch.name}</p>
                  <div className="mt-auto flex items-end justify-between gap-4 border-t border-sofra-line pt-4 text-xs">
                    <span className="text-sofra-muted">{dish.product.prep_minutes > 0 ? `About ${dish.product.prep_minutes} min` : 'From the menu'}</span>
                    <span className="font-semibold uppercase tracking-[0.14em] text-sofra-teal transition-colors duration-200 group-hover:text-sofra-burgundy">View <span aria-hidden="true">→</span></span>
                  </div>
                </Link>)}
              </div>}
            </div>}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="sofra-on-dark scroll-mt-24 bg-sofra-teal text-sofra-ivory" aria-labelledby="how-heading">
        <div className="sofra-container py-16 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[0.78fr_1.22fr] lg:gap-20">
            <div>
              <p className="sofra-eyebrow text-sofra-ivory/55">How ordering works</p>
              <h2 id="how-heading" className="mt-4 max-w-md font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-ivory sm:text-5xl">
                From menu to counter, in four steps.
              </h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-sofra-ivory/65 sm:text-base">
                Sofra keeps browsing open, checkout deliberate and pickup predictable. No hidden steps and no invented prices.
              </p>
            </div>
            <ol className="grid gap-px border border-sofra-ivory/20 bg-sofra-ivory/20 sm:grid-cols-2">
              {howItWorks.map((step, index) => (
                <li key={step.title} className="bg-sofra-teal p-6 sm:p-7">
                  <span className="font-display text-3xl leading-none text-sofra-ivory/35" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  <h3 className="mt-6 font-display text-2xl leading-tight text-sofra-ivory">{step.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-sofra-ivory/65">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="bg-sofra-paper pb-16 pt-16 sm:pb-24 sm:pt-24" aria-labelledby="closing-heading">
        <div className="sofra-container">
          <div className="relative overflow-hidden border border-sofra-line bg-sofra-ivory px-6 py-10 sm:px-10 sm:py-12 lg:grid lg:grid-cols-[1fr_auto] lg:items-end lg:gap-12 lg:px-14 lg:py-14">
            <span className="pointer-events-none absolute -right-8 -top-16 font-display text-[16rem] leading-none text-sofra-teal/[0.05]" aria-hidden="true">S</span>
            <div className="relative">
              <p className="sofra-eyebrow text-sofra-burgundy">Ready when you are</p>
              <h2 id="closing-heading" className="mt-4 max-w-2xl font-display text-4xl leading-[1.02] tracking-[-0.02em] text-sofra-teal sm:text-5xl">
                Pull up a chair. We’ll take it from here.
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-7 text-sofra-muted sm:text-base">
                Browse the published menus, choose a pickup time and collect from the counter. Your cart stays on this device until you order.
              </p>
            </div>
            <div className="relative mt-8 flex flex-col gap-3 sm:flex-row lg:mt-0 lg:flex-col lg:items-stretch">
              <Link to="/menu" className={buttonStyles({ size: 'lg' })}>Explore menus <span aria-hidden="true">→</span></Link>
              <Link to="/register" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>Create an account</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
