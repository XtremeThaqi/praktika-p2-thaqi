import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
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

type MenuState = 'loading' | 'ready' | 'notFound' | 'error'

function MenuLoading() {
  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <p className="sr-only" role="status">Loading the menu…</p>
      <section className="border-b border-white/10" aria-hidden="true">
        <div className="mx-auto max-w-7xl px-5 py-16 motion-reduce:animate-none animate-pulse sm:px-8 sm:py-24">
          <span className="block h-3 w-24 rounded-full bg-white/10" />
          <span className="mt-8 block h-14 w-2/3 rounded-2xl bg-white/[0.08] sm:h-20" />
          <span className="mt-4 block h-5 w-1/3 rounded-lg bg-white/[0.06]" />
          <span className="mt-8 block h-4 w-1/2 rounded-lg bg-white/[0.04]" />
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className="overflow-hidden rounded-[1.5rem] border border-white/10 bg-white/[0.025] motion-reduce:animate-none animate-pulse">
            <div className="aspect-[4/3] bg-white/[0.05]" />
            <div className="p-5"><span className="block h-6 w-2/3 rounded-lg bg-white/10" /><span className="mt-3 block h-4 w-full rounded bg-white/[0.05]" /><span className="mt-2 block h-4 w-3/4 rounded bg-white/[0.05]" /></div>
          </div>)}
        </div>
      </div>
    </main>
  )
}

function MenuStatus({ notFound, error, onRetry }: { notFound: boolean; error: string; onRetry: () => void }) {
  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <div className="mx-auto max-w-3xl px-5 py-20 text-center sm:px-8 sm:py-28">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-amber-300/80">{notFound ? 'Menu unavailable' : 'Connection problem'}</p>
        <h1 className="mt-5 font-display text-4xl leading-tight text-stone-50 sm:text-6xl">{notFound ? 'This menu isn’t available.' : 'We couldn’t load this menu.'}</h1>
        <p className="mx-auto mt-5 max-w-lg text-sm leading-7 text-stone-400 sm:text-base">
          {notFound
            ? 'The restaurant branch may not be published right now, or the address may be out of date.'
            : error}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {!notFound && <button type="button" onClick={onRetry} className="rounded-full bg-amber-300 px-5 py-2.5 text-sm font-semibold text-stone-950 transition hover:bg-amber-200">Try again</button>}
          <Link to="/menu" className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-200 transition hover:border-amber-300/40 hover:text-amber-200">Browse all menus</Link>
        </div>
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
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-stone-400">On the menu</p>
      <ul className="mt-4 border-l border-white/10">
        {categories.map((category) => <li key={category.id}>
          <a
            href={`#menu-category-${category.id}`}
            onClick={(event) => onSelect(event, category.id)}
            aria-current={activeCategory === category.id ? 'location' : undefined}
            className={`flex items-center justify-between gap-3 border-l-2 py-2.5 pl-4 pr-2 text-sm transition ${activeCategory === category.id ? 'border-amber-300 font-semibold text-amber-200' : 'border-transparent text-stone-400 hover:border-white/20 hover:text-stone-200'}`}
          >
            <span>{category.name}</span>
            <span className="text-xs tabular-nums text-stone-400">{category.products.length}</span>
          </a>
        </li>)}
      </ul>
    </nav>
  )
}

function MobileCategoryNav({ categories, activeCategory, onSelect }: {
  categories: PublicCategory[]
  activeCategory: number | null
  onSelect: (event: MouseEvent<HTMLAnchorElement>, id: number) => void
}) {
  if (!categories.length) return null
  return (
    <nav aria-label="Menu categories" className="sticky top-0 z-30 -mx-5 mb-8 border-y border-white/10 bg-[#0b0908]/95 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden">
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {categories.map((category) => <a
          key={category.id}
          href={`#menu-category-${category.id}`}
          onClick={(event) => onSelect(event, category.id)}
          aria-current={activeCategory === category.id ? 'location' : undefined}
          className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-semibold transition ${activeCategory === category.id ? 'border-amber-300/50 bg-amber-300 text-stone-950' : 'border-white/10 bg-white/[0.03] text-stone-400 hover:border-white/25 hover:text-stone-200'}`}
        >
          {category.name}
        </a>)}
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
    <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5" aria-labelledby="branch-details">
      <h2 id="branch-details" className="text-[0.68rem] font-semibold uppercase tracking-[0.28em] text-stone-400">Visit</h2>
      <address className="mt-4 text-sm not-italic leading-6 text-stone-400">
        {menu.branch.address_line_1}
        {menu.branch.address_line_2 && <><br />{menu.branch.address_line_2}</>}
        <br />{menu.branch.postal_code ? `${menu.branch.postal_code} ` : ''}{menu.branch.city}
      </address>
      {menu.branch.contact_phone && <a href={`tel:${phoneHref}`} className="mt-3 inline-block text-sm font-medium text-stone-300 underline decoration-white/20 underline-offset-4 transition hover:text-amber-200">{menu.branch.contact_phone}</a>}

      <div className="mt-6 border-t border-white/10 pt-5">
        <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-stone-400">Opening hours</h3>
        {days.length > 0 ? <>
          <dl className="mt-3 space-y-2 text-xs leading-5">
            {days.map(([weekday, hours]) => <div key={weekday} className="flex justify-between gap-3">
              <dt className="text-stone-400">{weekdayName(weekday)}</dt>
              <dd className="text-right tabular-nums text-stone-300">{hours.map(hourRange).join(', ')}</dd>
            </div>)}
          </dl>
          <p className="mt-3 text-[0.68rem] text-stone-400">Times shown in {menu.branch.timezone}.</p>
        </> : <p className="mt-3 text-xs leading-5 text-stone-400">Opening hours are not listed for this branch.</p>}
      </div>
    </section>
  )
}

function ProductCard({ product, onOpen }: { product: PublicProduct; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`View details for ${product.name}`}
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-[1.5rem] border border-white/10 bg-white/[0.03] text-left transition duration-300 hover:border-amber-300/35 hover:bg-white/[0.055] motion-safe:hover:-translate-y-1"
    >
      <span className="relative block aspect-[4/3] overflow-hidden border-b border-white/[0.07] bg-stone-900">
        <ProductMedia
          imageUrl={product.image_url}
          name={product.name}
          className="h-full w-full object-cover transition duration-700 motion-safe:group-hover:scale-[1.035]"
        />
        {product.groups.length > 0 && <span className="absolute left-3 top-3 rounded-full border border-white/10 bg-black/60 px-3 py-1 text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-amber-200/90 backdrop-blur">Customizable</span>}
      </span>
      <span className="flex flex-1 flex-col p-5">
        <span className="flex items-start justify-between gap-4">
          <span className="min-w-0 font-display text-2xl leading-tight text-stone-50">{product.name}</span>
          <span className="shrink-0 whitespace-nowrap pt-0.5 text-sm font-semibold tabular-nums text-amber-200">{euro(product.price_cents)}</span>
        </span>
        {product.description && <span className="mt-2 line-clamp-2 text-sm leading-6 text-stone-400">{product.description}</span>}
        <span className="mt-auto flex items-end justify-between gap-3 pt-5">
          <span className="min-w-0">
            {product.allergens && <span className="block truncate text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-stone-400">Allergens · {product.allergens}</span>}
            {product.prep_minutes > 0 && <span className="mt-1 block text-xs text-stone-400">About {product.prep_minutes} min</span>}
          </span>
          <span className="shrink-0 text-xs font-semibold uppercase tracking-[0.16em] text-stone-400 transition group-hover:text-amber-200">Details <span aria-hidden="true">→</span></span>
        </span>
      </span>
    </button>
  )
}

function EmptyMenu() {
  return (
    <div className="rounded-[1.75rem] border border-white/10 bg-white/[0.025] p-8 text-center sm:p-14">
      <p className="font-display text-3xl text-stone-100">The menu is being prepared.</p>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-stone-400">No dishes are published for this branch right now. Please check back soon or browse another menu.</p>
      <Link to="/menu" className="mt-6 inline-block rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-stone-200 transition hover:border-amber-300/40 hover:text-amber-200">Browse all menus</Link>
    </div>
  )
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
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const candidates = [...sections.entries()]
          .map(([id, element]) => ({ id, top: element.getBoundingClientRect().top }))
          .filter(({ top }) => top <= 150)
          .sort((a, b) => b.top - a.top)
        const next = candidates[0]?.id ?? menu.categories[0]?.id
        if (next) setActiveCategory(next)
      })
    }
    const observer = new IntersectionObserver(update, { rootMargin: '-80px 0px -55% 0px', threshold: [0, 0.25, 0.5, 1] })
    sections.forEach((element) => observer.observe(element))
    window.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [menu])

  function retry() {
    setMenu(null)
    setError('')
    setSelected(null)
    setState('loading')
    setAttempt((value) => value + 1)
  }

  function scrollToCategory(event: MouseEvent<HTMLAnchorElement>, id: number) {
    event.preventDefault()
    document.getElementById(`menu-category-${id}`)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    })
    setActiveCategory(id)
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
      {cartNotice && <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-3 text-sm text-amber-200 sm:px-8" role="status"><span>{cartNotice}</span><Link to="/cart" className="shrink-0 font-semibold underline underline-offset-4">Review cart</Link></div>}
      <section className="relative isolate overflow-hidden border-b border-white/10">
        {heroImage && <ProductMedia imageUrl={heroImage} name={menu.restaurant.name} decorative eager fallback={false} className="absolute inset-0 -z-10 h-full w-full object-cover opacity-20" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0b0908]/70 via-[#0b0908]/80 to-[#0b0908]" />
        <div className="pointer-events-none absolute -right-32 -top-40 -z-10 h-96 w-96 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="mx-auto max-w-7xl px-5 pb-14 pt-9 sm:px-8 sm:pb-20 sm:pt-14">
          <nav aria-label="Breadcrumb" className="sofra-rise flex items-center gap-2 text-xs text-stone-400">
            <Link to="/menu" className="transition hover:text-amber-200">All menus</Link>
            <span aria-hidden="true">/</span>
            <span className="truncate text-stone-400">{menu.restaurant.name}</span>
          </nav>
          <div className="sofra-rise mt-10 max-w-4xl">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-amber-300/85">{menu.branch.city} · Menu</p>
            <h1 className="mt-4 break-words font-display text-5xl leading-[1.03] tracking-tight text-stone-50 sm:text-7xl">{menu.restaurant.name}</h1>
            <p className="mt-4 text-xl text-stone-300 sm:text-2xl">{menu.branch.name}</p>
            {menu.restaurant.description && <p className="mt-5 max-w-2xl text-sm leading-7 text-stone-400 sm:text-base sm:leading-8">{menu.restaurant.description}</p>}
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-stone-400">
              <span>{address}</span>
              <span className="h-1 w-1 rounded-full bg-stone-700" aria-hidden="true" />
              <span className="tabular-nums">{dishes} {dishes === 1 ? 'dish' : 'dishes'}</span>
              <span className="h-1 w-1 rounded-full bg-stone-700" aria-hidden="true" />
              <span className="tabular-nums">{menu.categories.length} {menu.categories.length === 1 ? 'section' : 'sections'}</span>
              <span className="h-1 w-1 rounded-full bg-stone-700" aria-hidden="true" />
              <span>Prices in EUR</span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
          <aside className="hidden lg:block">
            <div className="sticky top-8 space-y-8">
              <CategoryNav categories={menu.categories} activeCategory={activeCategory} onSelect={scrollToCategory} />
              <BranchInfo menu={menu} />
            </div>
          </aside>

          <div className="min-w-0">
            <MobileCategoryNav categories={menu.categories} activeCategory={activeCategory} onSelect={scrollToCategory} />
            {menu.categories.length === 0 ? <EmptyMenu /> : <>
              <p className="mb-8 text-sm text-stone-400">Open a dish for its ingredients, allergens, and available choices. Dishes the branch has marked unavailable are hidden until they are available again.</p>
              {menu.categories.map((category, index) => <section
                key={category.id}
                id={`menu-category-${category.id}`}
                data-menu-category={category.id}
                ref={(node) => {
                  if (node) sectionRefs.current.set(category.id, node)
                  else sectionRefs.current.delete(category.id)
                }}
                aria-labelledby={`category-heading-${category.id}`}
                className="scroll-mt-24 border-t border-white/10 py-10 first:border-t-0 first:pt-0 lg:scroll-mt-8"
              >
                <div className="flex items-start justify-between gap-6">
                  <div className="min-w-0">
                    <h2 id={`category-heading-${category.id}`} className="break-words font-display text-3xl leading-tight text-stone-50 sm:text-4xl">{category.name}</h2>
                    {category.description && <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-400">{category.description}</p>}
                  </div>
                  <span className="mt-1 shrink-0 text-xs tabular-nums text-stone-700" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {category.products.map((product) => <ProductCard
                    key={product.id}
                    product={product}
                    onOpen={() => setSelected({ product, categoryName: category.name })}
                  />)}
                </div>
              </section>)}
              <div className="border-t border-white/10 pt-6 text-xs text-stone-400">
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
      <div className="mx-auto max-w-3xl px-5 py-20 text-center sm:px-8 sm:py-28">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-amber-300/80">Menu unavailable</p>
        <h1 className="mt-5 font-display text-4xl text-stone-50 sm:text-6xl">That menu address isn’t valid.</h1>
        <p className="mt-5 text-sm leading-7 text-stone-400">Choose a published menu from the list instead.</p>
        <Link to="/menu" className="mt-8 inline-block rounded-full bg-amber-300 px-5 py-2.5 text-sm font-semibold text-stone-950 transition hover:bg-amber-200">Browse all menus</Link>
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
