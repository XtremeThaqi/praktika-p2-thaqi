import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ApiError } from '../lib/api'
import {
  dishCount,
  euro,
  hourRange,
  publicMenu,
  weekdayName,
  type PublicCategory,
  type PublicMenu,
  type PublicOpeningHour,
  type PublicProduct,
} from '../lib/public-menu'
import { ProductDetailDialog } from '../components/ProductDetailDialog'
import { ProductMedia } from '../components/ProductMedia'
import { EmptyState } from '../components/ui/EmptyState'
import { categoryIdFromHash, centeredScrollLeft, resolveActiveCategory } from '../lib/menu-navigation'

type MenuState = 'loading' | 'ready' | 'notFound' | 'error'

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function MenuLoading() {
  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <p className="sr-only" role="status">Loading the menu…</p>
      <section className="border-b border-sofra-ivory/15" aria-hidden="true">
        <div className="sofra-container py-14 motion-reduce:animate-none animate-pulse sm:py-20">
          <span className="block h-3 w-24 bg-sofra-ivory/10" />
          <span className="mt-8 block h-14 w-2/3 bg-sofra-ivory/[0.08] sm:h-20" />
          <span className="mt-4 block h-5 w-1/3 bg-sofra-ivory/[0.06]" />
          <span className="mt-8 block h-4 w-1/2 bg-sofra-ivory/[0.04]" />
        </div>
      </section>
      <div className="sofra-container py-10 sm:py-14">
        <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className="rounded-sofra border border-sofra-ivory/10 bg-white/[0.025] p-5 motion-reduce:animate-none animate-pulse">
            <span className="block h-6 w-2/3 bg-sofra-ivory/10" />
            <span className="mt-3 block h-4 w-full bg-sofra-ivory/[0.05]" />
            <span className="mt-2 block h-4 w-3/4 bg-sofra-ivory/[0.05]" />
            <span className="mt-6 block h-10 w-full bg-sofra-ivory/[0.03]" />
          </div>)}
        </div>
      </div>
    </main>
  )
}

function MenuStatus({ notFound, error, onRetry }: { notFound: boolean; error: string; onRetry: () => void }) {
  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <div className="sofra-container py-16 sm:py-24">
        <EmptyState
          surface="dark"
          eyebrow={notFound ? 'Menu unavailable' : 'Connection problem'}
          title={notFound ? 'This menu isn’t available.' : 'We couldn’t load this menu.'}
          description={notFound
            ? 'The restaurant branch may not be published right now, or the address may be out of date.'
            : error}
          action={<>
            {!notFound && <button type="button" onClick={onRetry} className="min-h-11 rounded-sofra bg-sofra-ivory px-5 py-2.5 text-sm font-semibold text-sofra-teal transition-colors duration-200 hover:bg-sofra-ivory-deep">Try again</button>}
            <Link to="/menu" className="min-h-11 rounded-sofra border border-sofra-ivory/30 px-5 py-2.5 text-sm font-semibold text-sofra-ivory transition-colors duration-200 hover:border-sofra-ivory/60">Browse all menus</Link>
          </>}
          className="max-w-3xl"
        />
      </div>
    </main>
  )
}

function CategoryNav({ categories, activeCategory, onSelect }: {
  categories: PublicCategory[]
  activeCategory: number | null
  onSelect: (event: MouseEvent<HTMLAnchorElement>, id: number) => void
}) {
  return (
    <nav aria-label="Menu categories">
      <p className="sofra-eyebrow text-sofra-ivory/45">On the menu</p>
      <ol className="mt-4 border-l border-sofra-ivory/15">
        {categories.map((category, index) => {
          const active = activeCategory === category.id
          return <li key={category.id}>
            <a
              href={`#menu-category-${category.id}`}
              onClick={(event) => onSelect(event, category.id)}
              aria-current={active ? 'location' : undefined}
              className={`group flex items-baseline gap-3 border-l-2 py-2.5 pl-3.5 pr-2 text-sm transition-colors duration-200 ${active ? 'border-sofra-ivory bg-white/[0.05] font-semibold text-sofra-ivory' : 'border-transparent text-sofra-ivory/55 hover:border-sofra-ivory/25 hover:text-sofra-ivory'}`}
            >
              <span className="w-5 shrink-0 text-[0.62rem] tabular-nums text-sofra-ivory/30">{String(index + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">{category.name}</span>
              <span className={`shrink-0 text-[0.68rem] tabular-nums ${active ? 'text-sofra-ivory/55' : 'text-sofra-ivory/30'}`}>{category.products.length}</span>
            </a>
          </li>
        })}
      </ol>
    </nav>
  )
}

function MobileCategoryNav({ categories, activeCategory, onSelect }: {
  categories: PublicCategory[]
  activeCategory: number | null
  onSelect: (event: MouseEvent<HTMLAnchorElement>, id: number) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (activeCategory === null) return
    const container = listRef.current
    const chip = container?.querySelector<HTMLElement>(`[data-category="${activeCategory}"]`)
    if (!container || !chip) return
    container.scrollTo({ left: centeredScrollLeft(chip.offsetLeft, chip.clientWidth, container.clientWidth), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [activeCategory])

  if (!categories.length) return null
  return (
    <nav aria-label="Menu categories" className="sticky top-[4.5rem] z-30 -mx-5 mb-8 border-y border-sofra-ivory/15 bg-sofra-teal-deep/95 px-5 py-2.5 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden">
      <div ref={listRef} className="no-scrollbar flex gap-2 overflow-x-auto">
        {categories.map((category) => {
          const active = activeCategory === category.id
          return <a
            key={category.id}
            data-category={category.id}
            href={`#menu-category-${category.id}`}
            onClick={(event) => onSelect(event, category.id)}
            aria-current={active ? 'location' : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-sofra border px-3.5 text-xs font-semibold transition-colors duration-200 ${active ? 'border-sofra-ivory bg-sofra-ivory text-sofra-teal' : 'border-sofra-ivory/15 bg-white/[0.03] text-sofra-ivory/60 hover:border-sofra-ivory/40 hover:text-sofra-ivory'}`}
          >
            {category.name}
            <span className={`text-[0.62rem] tabular-nums ${active ? 'text-sofra-teal/55' : 'text-sofra-ivory/35'}`}>{category.products.length}</span>
          </a>
        })}
      </div>
    </nav>
  )
}

function BranchInfo({ menu }: { menu: PublicMenu }) {
  const byDay = new Map<number, PublicOpeningHour[]>()
  for (const hour of menu.branch.opening_hours) {
    byDay.set(hour.weekday, [...(byDay.get(hour.weekday) ?? []), hour])
  }
  const days = [...byDay.entries()].sort((a, b) => a[0] - b[0])
  const phoneHref = menu.branch.contact_phone?.replace(/[^\d+]/g, '') ?? ''

  return (
    <section className="border-t border-sofra-ivory/15 pt-6" aria-labelledby="branch-details">
      <h2 id="branch-details" className="sofra-eyebrow text-sofra-ivory/45">Visit</h2>
      <address className="mt-3 text-sm not-italic leading-6 text-sofra-ivory/60">
        {menu.branch.address_line_1}
        {menu.branch.address_line_2 && <><br />{menu.branch.address_line_2}</>}
        <br />{menu.branch.postal_code ? `${menu.branch.postal_code} ` : ''}{menu.branch.city}
      </address>
      {menu.branch.contact_phone && <a href={`tel:${phoneHref}`} className="mt-3 inline-block text-sm font-medium text-sofra-ivory/75 underline decoration-sofra-ivory/25 underline-offset-4 transition-colors duration-200 hover:text-sofra-ivory">{menu.branch.contact_phone}</a>}

      <div className="mt-5 border-t border-sofra-ivory/10 pt-4">
        <h3 className="sofra-eyebrow text-sofra-ivory/40">Opening hours</h3>
        {days.length > 0 ? <>
          <dl className="mt-3 space-y-2 text-xs leading-5">
            {days.map(([weekday, hours]) => <div key={weekday} className="flex justify-between gap-3">
              <dt className="text-sofra-ivory/45">{weekdayName(weekday)}</dt>
              <dd className="text-right tabular-nums text-sofra-ivory/65">{hours.map(hourRange).join(', ')}</dd>
            </div>)}
          </dl>
          <p className="mt-3 text-[0.66rem] leading-5 text-sofra-ivory/35">Times shown in {menu.branch.timezone}.</p>
        </> : <p className="mt-3 text-xs leading-5 text-sofra-ivory/45">Opening hours are not listed for this branch.</p>}
      </div>
    </section>
  )
}

function ProductRow({ product, onOpen }: { product: PublicProduct; onOpen: () => void }) {
  const customizable = product.groups.length > 0
  return (
    <li className="group">
      <button
        type="button"
        id={`menu-product-${product.id}`}
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`${customizable ? 'Customize' : 'View'} ${product.name}, ${euro(product.price_cents)}`}
        className="flex w-full scroll-mt-[9rem] gap-4 py-5 text-left transition-colors duration-200 hover:bg-white/[0.03] sm:gap-6 lg:scroll-mt-24"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
            <span className="break-words font-display text-xl leading-tight text-sofra-ivory sm:text-2xl">{product.name}</span>
            {customizable && <span className="border border-sofra-ivory/20 px-1.5 py-0.5 text-[0.55rem] font-semibold uppercase tracking-[0.16em] text-sofra-ivory/55">Customizable</span>}
          </span>
          {product.description && <span className="mt-2 line-clamp-3 block max-w-2xl text-sm leading-6 text-sofra-ivory/60">{product.description}</span>}
          <span className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-5 text-sofra-ivory/45">
            {product.prep_minutes > 0 && <span>About {product.prep_minutes} min</span>}
            {product.allergens && <span className="line-clamp-1">Allergens · {product.allergens}</span>}
            {customizable && <span>{product.groups.length} {product.groups.length === 1 ? 'choice group' : 'choice groups'}</span>}
          </span>
        </span>
        {product.image_url && <span className="hidden h-20 w-24 shrink-0 overflow-hidden border border-sofra-ivory/10 sm:block">
          <ProductMedia
            imageUrl={product.image_url}
            name={product.name}
            className="h-full w-full object-cover transition-opacity duration-200 motion-safe:group-hover:opacity-90"
          />
        </span>}
        <span className="flex w-20 shrink-0 flex-col items-end justify-between gap-3 sm:w-28">
          <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-sofra-ivory">{euro(product.price_cents)}</span>
          <span className="text-right text-[0.6rem] font-semibold uppercase leading-4 tracking-[0.14em] text-sofra-ivory/45 transition-colors duration-200 group-hover:text-sofra-ivory">{customizable ? 'Customize' : 'View'} <span aria-hidden="true">→</span></span>
        </span>
      </button>
    </li>
  )
}

function EmptyMenu() {
  return <EmptyState
    surface="dark"
    eyebrow="Menu in preparation"
    title="The menu is being prepared."
    description="No dishes are published for this branch right now. Please check back soon or browse another menu."
    action={<Link to="/menu" className="min-h-11 rounded-sofra border border-sofra-ivory/25 px-5 py-2.5 text-sm font-semibold text-sofra-ivory transition-colors duration-200 hover:border-sofra-ivory/55">Browse all menus</Link>}
  />
}

function MenuContent({ branchId }: { branchId: number }) {
  const [menu, setMenu] = useState<PublicMenu | null>(null)
  const [state, setState] = useState<MenuState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [activeCategory, setActiveCategory] = useState<number | null>(null)
  const [selected, setSelected] = useState<{ product: PublicProduct; categoryName: string } | null>(null)
  const [cartNotice, setCartNotice] = useState('')
  const sectionRefs = useRef(new Map<number, HTMLElement>())
  const scrollLock = useRef(0)
  const { hash } = useLocation()

  useEffect(() => {
    const controller = new AbortController()
    publicMenu.menu(branchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setMenu(data)
        setActiveCategory(data.categories[0]?.id ?? null)
        setState('ready')
        document.title = `${data.restaurant.name} · ${data.branch.name} menu | Sofra`
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 404) {
          setState('notFound')
          document.title = 'Menu unavailable | Sofra'
          return
        }
        setState('error')
        setError(cause instanceof Error ? cause.message : 'The menu could not be loaded. Please try again.')
      })
    return () => controller.abort()
  }, [branchId, attempt])

  useEffect(() => () => { document.title = 'Sofra' }, [])

  useEffect(() => {
    if (!menu || menu.categories.length === 0) return
    const sections = sectionRefs.current
    let frame = 0

    const update = () => {
      if (Date.now() < scrollLock.current) return
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const offset = window.innerWidth >= 1024 ? 112 : 160
        const measured = [...sections.entries()]
          .map(([id, element]) => ({ id, top: element.getBoundingClientRect().top }))
        const next = resolveActiveCategory(measured, offset, menu.categories[0]?.id ?? null)
        if (next) setActiveCategory((current) => current === next ? current : next)
      })
    }

    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    update()
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [menu])

  useEffect(() => {
    if (!menu || !hash) return
    let id = ''
    try { id = decodeURIComponent(hash.slice(1)) } catch { return }
    if (!id) return
    const category = categoryIdFromHash(hash, menu.categories)
    if (category !== null) {
      // oxlint-disable-next-line react/set-state-in-effect -- following an in-page hash target is an external navigation event.
      setActiveCategory(category)
      scrollLock.current = Date.now() + 900
    }
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [menu, hash])

  function retry() {
    setMenu(null)
    setError('')
    setSelected(null)
    setState('loading')
    setAttempt((value) => value + 1)
  }

  function scrollToCategory(event: MouseEvent<HTMLAnchorElement>, id: number) {
    event.preventDefault()
    setActiveCategory(id)
    scrollLock.current = Date.now() + 750
    document.getElementById(`menu-category-${id}`)?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  if (state === 'loading') return <MenuLoading />
  if (state === 'notFound' || state === 'error' || !menu) {
    return <MenuStatus notFound={state === 'notFound'} error={error} onRetry={retry} />
  }

  const dishes = dishCount(menu)
  const heroImage = menu.categories.flatMap((category) => category.products).find((product) => product.image_url)?.image_url ?? null
  const address = [menu.branch.address_line_1, menu.branch.address_line_2, menu.branch.city].filter(Boolean).join(', ')

  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      {cartNotice && <div className="sofra-container flex items-center justify-between gap-3 py-3 text-sm text-sofra-ivory" role="status" aria-live="polite"><span>{cartNotice}</span><Link to="/cart" className="shrink-0 font-semibold underline underline-offset-4">Review cart</Link></div>}
      <section className="relative isolate overflow-hidden border-b border-sofra-ivory/15">
        {heroImage && <ProductMedia imageUrl={heroImage} name={menu.restaurant.name} decorative eager fallback={false} className="absolute inset-0 -z-20 h-full w-full object-cover opacity-20" />}
        <div className="absolute inset-0 -z-10 bg-sofra-teal-deep/85" />
        <div className="sofra-container pb-12 pt-8 sm:pb-16 sm:pt-12">
          <nav aria-label="Breadcrumb" className="sofra-rise flex items-center gap-2 text-xs text-sofra-ivory/50">
            <Link to="/menu" className="transition-colors duration-200 hover:text-sofra-ivory">All menus</Link>
            <span aria-hidden="true">/</span>
            <span className="truncate text-sofra-ivory/60">{menu.restaurant.name}</span>
          </nav>
          <div className="sofra-rise mt-9 max-w-4xl">
            <p className="sofra-eyebrow text-sofra-ivory/50">{menu.branch.city} · Menu</p>
            <h1 className="mt-4 break-words font-display text-5xl leading-[0.98] tracking-[-0.03em] text-sofra-ivory sm:text-6xl xl:text-7xl">{menu.restaurant.name}</h1>
            <p className="mt-3 text-lg text-sofra-ivory/75 sm:text-xl">{menu.branch.name}</p>
            {menu.restaurant.description && <p className="mt-4 max-w-2xl text-sm leading-7 text-sofra-ivory/60 sm:text-base sm:leading-8">{menu.restaurant.description}</p>}
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-sofra-ivory/55">
              <span>{address}</span>
              <span className="h-1 w-1 bg-sofra-ivory/30" aria-hidden="true" />
              <span className="tabular-nums">{dishes} {dishes === 1 ? 'dish' : 'dishes'}</span>
              <span className="h-1 w-1 bg-sofra-ivory/30" aria-hidden="true" />
              <span className="tabular-nums">{menu.categories.length} {menu.categories.length === 1 ? 'section' : 'sections'}</span>
              <span className="h-1 w-1 bg-sofra-ivory/30" aria-hidden="true" />
              <span>Prices in EUR</span>
            </div>
          </div>
        </div>
      </section>

      <div className="sofra-container py-8 sm:py-12">
        <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14 xl:gap-20">
          <aside className="hidden lg:block">
            <div className="no-scrollbar sticky top-[5.5rem] max-h-[calc(100dvh-7rem)] space-y-7 overflow-y-auto pb-6 pr-1">
              <CategoryNav categories={menu.categories} activeCategory={activeCategory} onSelect={scrollToCategory} />
              <BranchInfo menu={menu} />
            </div>
          </aside>

          <div className="min-w-0">
            <MobileCategoryNav categories={menu.categories} activeCategory={activeCategory} onSelect={scrollToCategory} />
            {menu.categories.length === 0 ? <EmptyMenu /> : <>
              <p className="mb-7 max-w-2xl text-sm leading-6 text-sofra-ivory/50">Open a dish for its ingredients, allergens and available choices. Dishes the branch has marked unavailable are hidden until they are available again.</p>
              {menu.categories.map((category, index) => <section
                key={category.id}
                id={`menu-category-${category.id}`}
                data-menu-category={category.id}
                ref={(node) => {
                  if (node) sectionRefs.current.set(category.id, node)
                  else sectionRefs.current.delete(category.id)
                }}
                aria-labelledby={`category-heading-${category.id}`}
                className="scroll-mt-[9rem] border-t border-sofra-ivory/15 py-9 first:border-t-0 first:pt-0 lg:scroll-mt-24"
              >
                <div className="flex items-end justify-between gap-6 border-b border-sofra-ivory/10 pb-4">
                  <div className="min-w-0">
                    <p className="sofra-eyebrow text-sofra-ivory/35">{String(index + 1).padStart(2, '0')} · {category.products.length} {category.products.length === 1 ? 'dish' : 'dishes'}</p>
                    <h2 id={`category-heading-${category.id}`} className="mt-2 break-words font-display text-3xl leading-tight text-sofra-ivory sm:text-4xl">{category.name}</h2>
                    {category.description && <p className="mt-2 max-w-2xl text-sm leading-6 text-sofra-ivory/55">{category.description}</p>}
                  </div>
                </div>
                <ul className="divide-y divide-sofra-ivory/10">
                  {category.products.map((product) => <ProductRow
                    key={product.id}
                    product={product}
                    onOpen={() => setSelected({ product, categoryName: category.name })}
                  />)}
                </ul>
              </section>)}
              <div className="border-t border-sofra-ivory/15 pt-6 text-xs leading-5 text-sofra-ivory/40">
                <p>Menu prices and availability are published by the restaurant. Please confirm allergies directly with the branch.</p>
              </div>
            </>}
          </div>
        </div>
      </div>

      {selected && <ProductDetailDialog
        key={selected.product.id}
        product={selected.product}
        categoryName={selected.categoryName}
        restaurantName={menu.restaurant.name}
        branch={{ id: menu.branch.id, name: menu.branch.name, restaurantName: menu.restaurant.name }}
        onSaved={(message) => setCartNotice(message)}
        onDismiss={() => setSelected(null)}
      />}
    </main>
  )
}

function InvalidMenu() {
  useEffect(() => { document.title = 'Menu unavailable | Sofra' }, [])
  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <div className="sofra-container py-16 sm:py-24">
        <EmptyState
          surface="dark"
          eyebrow="Menu unavailable"
          title="That menu address isn’t valid."
          description="Choose a published menu from the list instead."
          action={<Link to="/menu" className="min-h-11 rounded-sofra bg-sofra-ivory px-5 py-2.5 text-sm font-semibold text-sofra-teal transition-colors duration-200 hover:bg-sofra-ivory-deep">Browse all menus</Link>}
          className="max-w-3xl"
        />
      </div>
    </main>
  )
}

export function PublicMenuPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  if (!Number.isInteger(id) || id < 1) return <InvalidMenu />
  return <MenuContent key={id} branchId={id} />
}
