import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ApiError } from '../lib/api'
import {
  dishCount,
  euro,
  isSoldOut,
  phoneHref,
  publicMenu,
  soldOutCount,
  type PublicBranchLink,
  type PublicCategory,
  type PublicMenu,
  type PublicProduct,
} from '../lib/public-menu'
import { openingState } from '../lib/restaurant-hours'
import { estimatedSubtotal, makeLine } from '../lib/cart-domain'
import { useCart } from '../cart/context'
import { dishCountLabel } from '../lib/menu-selection'
import { demoSite, isDemoStaffBranch } from '../lib/demo'
import { BranchPickupCard } from '../components/BranchPickupCard'
import { ProductDetailDialog } from '../components/ProductDetailDialog'
import { ProductMedia } from '../components/ProductMedia'
import { EmptyState } from '../components/ui/EmptyState'
import { buttonStyles } from '../components/ui/buttonStyles'
import { categoryIdFromHash, centeredScrollLeft, resolveActiveCategory } from '../lib/menu-navigation'

type MenuState = 'loading' | 'ready' | 'notFound' | 'error'

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function MenuLoading() {
  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      <p className="sr-only" role="status">Loading the menu...</p>
      <section className="sofra-on-dark border-b border-sofra-on-teal/20 bg-sofra-teal-deep" aria-hidden="true">
        <div className="sofra-container py-12 motion-reduce:animate-none animate-pulse sm:py-16">
          <span className="block h-3 w-24 rounded-sofra-sm bg-sofra-on-teal/20" />
          <span className="mt-8 block h-12 w-2/3 rounded-sofra-sm bg-sofra-on-teal/15 sm:h-16" />
          <span className="mt-4 block h-5 w-1/3 rounded-sofra-sm bg-sofra-on-teal/10" />
          <span className="mt-8 block h-4 w-1/2 rounded-sofra-sm bg-sofra-on-teal/10" />
        </div>
      </section>
      <div className="sofra-container py-8 sm:py-12">
        <div className="grid gap-4 md:grid-cols-2" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex gap-4 rounded-sofra border border-sofra-line bg-sofra-field p-4 motion-reduce:animate-none animate-pulse">
            <span className="flex-1">
              <span className="block h-6 w-2/3 rounded-sofra-sm bg-sofra-sand" />
              <span className="mt-3 block h-4 w-full rounded-sofra-sm bg-sofra-sand/60" />
              <span className="mt-2 block h-4 w-3/4 rounded-sofra-sm bg-sofra-sand/60" />
              <span className="mt-5 block h-4 w-16 rounded-sofra-sm bg-sofra-sand" />
            </span>
            <span className="h-24 w-24 shrink-0 rounded-sofra-sm bg-sofra-sand sm:h-28 sm:w-28" />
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
          as="h1"
          title={notFound ? 'This menu isn’t available' : 'We couldn’t load this menu'}
          description={notFound
            ? 'This restaurant may not be taking orders right now, or the link may be out of date.'
            : error}
          action={<>
            {!notFound && <button type="button" onClick={onRetry} className={buttonStyles({ variant: 'primary' })}>Try again</button>}
            <Link to="/menu" className={buttonStyles({ variant: 'secondary' })}>See all restaurants</Link>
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
      <h2 className="font-display text-lg text-sofra-teal">Menu</h2>
      <ul className="mt-3 space-y-1">
        {categories.map((category) => {
          const active = activeCategory === category.id
          return <li key={category.id}>
            <a
              href={`#menu-category-${category.id}`}
              onClick={(event) => onSelect(event, category.id)}
              aria-current={active ? 'location' : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-sofra-sm px-3 py-2 text-sm transition-colors duration-200 ${active ? 'bg-sofra-teal font-semibold text-sofra-on-teal' : 'text-sofra-ink hover:bg-sofra-ivory hover:text-sofra-teal'}`}
            >
              <span className="min-w-0 flex-1">{category.name}</span>
              <span className={`shrink-0 text-xs tabular-nums ${active ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{category.products.length}</span>
            </a>
          </li>
        })}
      </ul>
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

  // One category needs no jump list: its heading is right below.
  if (categories.length < 2) return null
  return (
    <nav aria-label="Menu categories" className="sticky top-[4.5rem] z-30 -mx-5 mb-6 border-b border-sofra-line bg-sofra-paper px-5 py-2.5 sm:-mx-8 sm:px-8 lg:hidden">
      <div ref={listRef} className="no-scrollbar flex gap-2 overflow-x-auto">
        {categories.map((category) => {
          const active = activeCategory === category.id
          return <a
            key={category.id}
            data-category={category.id}
            href={`#menu-category-${category.id}`}
            onClick={(event) => onSelect(event, category.id)}
            aria-current={active ? 'location' : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-sofra-sm border px-3.5 text-sm font-semibold transition-colors duration-200 ${active ? 'border-sofra-teal bg-sofra-teal text-sofra-on-teal' : 'border-sofra-line bg-sofra-field text-sofra-ink hover:border-sofra-teal'}`}
          >
            {category.name}
            <span className={`text-xs tabular-nums ${active ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{category.products.length}</span>
          </a>
        })}
      </div>
    </nav>
  )
}

/** A sold-out dish stays in its place on the menu, labelled, and cannot be opened or added. */
function SoldOutCard({ product }: { product: PublicProduct }) {
  return (
    <li>
      <div
        id={`menu-product-${product.id}`}
        className="flex h-full w-full scroll-mt-[9rem] gap-4 rounded-sofra border border-dashed border-sofra-line bg-sofra-field/60 p-4 text-left lg:scroll-mt-24"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="break-words font-display text-lg leading-snug text-sofra-ink sm:text-xl">{product.name}</span>
          {product.description && <span className="mt-1.5 line-clamp-2 text-sm leading-6 text-sofra-muted">{product.description}</span>}
          {product.allergens && <span className="mt-1.5 line-clamp-1 text-xs leading-5 text-sofra-muted">Allergens: {product.allergens}</span>}
          <span aria-hidden="true" className="block min-h-3 flex-1" />
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center rounded-full border border-sofra-ink/70 px-2.5 py-0.5 text-xs font-semibold text-sofra-ink">Sold out</span>
            <span className="text-sm tabular-nums text-sofra-muted">{euro(product.price_cents)}</span>
          </span>
        </span>
        <span className="relative h-24 w-24 shrink-0 sm:h-28 sm:w-28">
          <ProductMedia
            imageUrl={product.image_url}
            name={product.name}
            decorative
            className="h-full w-full overflow-hidden rounded-sofra-sm opacity-60 grayscale"
          />
        </span>
      </div>
    </li>
  )
}

function ProductCard({ product, onOpen, onQuickAdd }: { product: PublicProduct; onOpen: () => void; onQuickAdd: () => boolean }) {
  const [added, setAdded] = useState(false)
  useEffect(() => {
    if (!added) return
    const timer = window.setTimeout(() => setAdded(false), 1500)
    return () => window.clearTimeout(timer)
  }, [added])
  if (isSoldOut(product)) return <SoldOutCard product={product} />
  const customizable = product.groups.length > 0
  return (
    <li className="relative">
      <button
        type="button"
        id={`menu-product-${product.id}`}
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`View ${product.name}, ${euro(product.price_cents)}`}
        className="group flex h-full w-full scroll-mt-[9rem] gap-4 rounded-sofra border border-sofra-line bg-sofra-field p-4 text-left shadow-sofra-sm transition-colors duration-200 hover:border-sofra-teal lg:scroll-mt-24"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="break-words font-display text-lg leading-snug text-sofra-teal sm:text-xl">{product.name}</span>
          {product.description && <span className="mt-1.5 line-clamp-2 text-sm leading-6 text-sofra-muted">{product.description}</span>}
          {product.allergens && <span className="mt-1.5 line-clamp-1 text-xs leading-5 text-sofra-muted">Allergens: {product.allergens}</span>}
          <span aria-hidden="true" className="block min-h-3 flex-1" />
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-base font-semibold tabular-nums text-sofra-ink">{euro(product.price_cents)}</span>
            {customizable && <span className="text-xs text-sofra-muted">Choices available</span>}
          </span>
        </span>
        <span className="relative h-24 w-24 shrink-0 sm:h-28 sm:w-28">
          <ProductMedia
            imageUrl={product.image_url}
            name={product.name}
            decorative
            className="h-full w-full overflow-hidden rounded-sofra-sm"
          />
          {customizable && <span aria-hidden="true" className="absolute -bottom-1.5 -right-1.5 inline-flex h-9 w-9 items-center justify-center rounded-sofra-sm border-2 border-sofra-field bg-sofra-paprika text-sofra-on-paprika transition-colors duration-200 group-hover:bg-sofra-paprika-deep">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 3v10M3 8h10" /></svg>
          </span>}
        </span>
      </button>
      {/* Nothing to choose: add straight from the menu. A sibling of the card's button, since buttons can't nest. */}
      {!customizable && <button
        type="button"
        onClick={() => { if (onQuickAdd()) setAdded(true) }}
        aria-label={`Add ${product.name} to cart, ${euro(product.price_cents)}`}
        className="absolute bottom-2.5 right-2.5 inline-flex h-9 items-center gap-1 rounded-sofra-sm border-2 border-sofra-field bg-sofra-paprika px-2.5 text-sm font-semibold text-sofra-on-paprika transition-colors duration-200 hover:bg-sofra-paprika-deep"
      >
        {added
          ? <><svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3.5 3.5L13 5" /></svg>Added</>
          : <><svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 3v10M3 8h10" /></svg>Add</>}
      </button>}
    </li>
  )
}

/** Other locations of the same restaurant, shown in the hero when there is more than one. */
function BranchSwitcher({ restaurantName, branches, currentId }: { restaurantName: string; branches: PublicBranchLink[]; currentId: number }) {
  if (branches.length < 2) return null
  return (
    <nav aria-labelledby="branch-switcher-title" className="mt-7 border-t border-sofra-on-teal/20 pt-5">
      <p id="branch-switcher-title" className="text-sm font-semibold text-sofra-on-teal-muted">
        {branches.length} locations<span className="sr-only"> of {restaurantName}</span>
      </p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {branches.map((branch) => {
          const current = branch.id === currentId
          const status = branch.open_now === true ? 'open now' : branch.open_now === false ? 'closed now' : null
          const content = <>
            {branch.open_now !== null && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${branch.open_now ? (current ? 'bg-sofra-success' : 'bg-sofra-saffron') : current ? 'border border-sofra-teal' : 'border border-sofra-on-teal-muted'}`} />}
            <span className="font-semibold">{branch.name}</span>
            <span className={current ? 'text-sofra-teal/80' : 'text-sofra-on-teal-muted'}>{branch.city}</span>
            {status && <span className="sr-only">, {status}</span>}
          </>
          return <li key={branch.id}>
            {current
              ? <span aria-current="page" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sofra-on-teal bg-sofra-on-teal px-4 text-sm text-sofra-teal">{content}<span className="sr-only"> (this menu)</span></span>
              : <Link to={`/menu/${branch.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sofra-on-teal/40 px-4 text-sm text-sofra-on-teal transition-colors duration-200 hover:border-sofra-on-teal hover:bg-sofra-on-teal/10">{content}</Link>}
          </li>
        })}
      </ul>
    </nav>
  )
}

function EmptyMenu() {
  return <EmptyState
    title="No dishes to order right now"
    description="This restaurant has no dishes available at the moment. Please check back soon or choose another restaurant."
    action={<Link to="/menu" className={buttonStyles({ variant: 'secondary' })}>See all restaurants</Link>}
  />
}

function MenuContent({ branchId }: { branchId: number }) {
  const [menu, setMenu] = useState<PublicMenu | null>(null)
  const [state, setState] = useState<MenuState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [activeCategory, setActiveCategory] = useState<number | null>(null)
  const [selected, setSelected] = useState<{ product: PublicProduct; categoryName: string } | null>(null)
  const cart = useCart()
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

  // One of a dish with nothing to choose. A cart from another branch needs the dialog's "Replace cart?" step.
  function quickAdd(product: PublicProduct, categoryName: string): boolean {
    if (!menu) return false
    try {
      const line = makeLine(menu.branch.id, product, [], 1, '', crypto.randomUUID())
      if (cart.add({ id: menu.branch.id, name: menu.branch.name, restaurantName: menu.restaurant.name }, line) === 'branch_conflict') {
        setSelected({ product, categoryName })
        return false
      }
      setCartNotice(`${product.name} added to cart.`)
      return true
    } catch (cause) {
      setCartNotice(cause instanceof Error ? cause.message : 'Could not update the cart.')
      return false
    }
  }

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
  const soldOut = soldOutCount(menu)
  const heroImage = menu.categories.flatMap((category) => category.products).find((product) => product.image_url)?.image_url ?? null
  const address = [menu.branch.address_line_1, menu.branch.address_line_2, menu.branch.city].filter(Boolean).join(', ')
  const opening = openingState(menu.branch.opening_hours, menu.branch.timezone)
  const phone = menu.branch.contact_phone

  return (
    <main id="public-main" tabIndex={-1} className="flex-1 outline-none">
      {cartNotice && <div className="border-b border-sofra-line bg-sofra-saffron/20" role="status" aria-live="polite"><div className="sofra-container flex items-center justify-between gap-3 py-3 text-sm text-sofra-ink"><span>{cartNotice}</span><Link to="/cart" className="shrink-0 font-semibold text-sofra-paprika-text underline underline-offset-4">Review cart</Link></div></div>}
      <section className="sofra-on-dark relative isolate overflow-hidden border-b border-sofra-on-teal/20 bg-sofra-teal-deep">
        {heroImage && <ProductMedia imageUrl={heroImage} name={menu.restaurant.name} decorative eager fallback={false} fill className="-z-20 h-full w-full opacity-25" />}
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-sofra-teal-deep via-sofra-teal-deep/95 to-sofra-teal-deep/75" />
        <div className="sofra-container pb-10 pt-6 sm:pb-14 sm:pt-8">
          <nav aria-label="Breadcrumb" className="text-sm text-sofra-on-teal-muted">
            <ol className="flex min-w-0 items-center gap-2">
              <li><Link to="/menu" className="underline-offset-4 transition-colors duration-200 hover:text-sofra-on-teal hover:underline">Restaurants</Link></li>
              <li aria-hidden="true">/</li>
              <li className="min-w-0 truncate" aria-current="page">{menu.restaurant.name}</li>
            </ol>
          </nav>
          <div className="sofra-rise mt-8 max-w-3xl">
            <h1 className="break-words font-display text-4xl leading-[1.02] tracking-[-0.025em] text-sofra-on-teal sm:text-6xl">{menu.restaurant.name}</h1>
            <p className="mt-2 text-lg text-sofra-on-teal sm:text-xl">{menu.branch.name} · {menu.branch.city}</p>
            {menu.restaurant.description && <p className="mt-4 max-w-2xl text-base leading-7 text-sofra-on-teal-muted">{menu.restaurant.description}</p>}
            {demoSite && isDemoStaffBranch(menu.restaurant.slug, menu.branch.slug) && <p className="mt-4 inline-block rounded-sofra bg-sofra-saffron px-3 py-2 text-sm font-semibold text-sofra-ink">Try the live demo here: the demo staff receive orders from this branch.</p>}
          </div>
          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-sm text-sofra-on-teal-muted">
            {opening.state !== 'unknown' && <li className="inline-flex items-center gap-2 font-semibold text-sofra-on-teal">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${opening.state === 'open' ? 'bg-sofra-saffron' : 'border border-sofra-on-teal-muted'}`} />
              {opening.label}
            </li>}
            <li>{address}</li>
            {phone && <li><a href={`tel:${phoneHref(phone)}`} className="underline decoration-sofra-on-teal-muted/60 underline-offset-4 transition-colors duration-200 hover:text-sofra-on-teal">{phone}</a></li>}
            <li className="tabular-nums">{dishCountLabel(dishes, soldOut)} · prices in EUR</li>
          </ul>
          <BranchSwitcher restaurantName={menu.restaurant.name} branches={menu.restaurant.branches ?? []} currentId={menu.branch.id} />
        </div>
      </section>

      <div className="sofra-container py-6 sm:py-10">
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 xl:gap-14">
          <aside className="hidden lg:block">
            <div className="no-scrollbar sticky top-[5.5rem] max-h-[calc(100dvh-7rem)] space-y-6 overflow-y-auto pb-6 pr-1">
              {menu.categories.length > 1 && <CategoryNav categories={menu.categories} activeCategory={activeCategory} onSelect={scrollToCategory} />}
              <BranchPickupCard branch={menu.branch} idPrefix="aside" />
            </div>
          </aside>

          <div className="min-w-0">
            <MobileCategoryNav categories={menu.categories} activeCategory={activeCategory} onSelect={scrollToCategory} />
            {menu.categories.length === 0 ? <EmptyMenu /> : <>
              {menu.categories.map((category) => <section
                key={category.id}
                id={`menu-category-${category.id}`}
                data-menu-category={category.id}
                ref={(node) => {
                  if (node) sectionRefs.current.set(category.id, node)
                  else sectionRefs.current.delete(category.id)
                }}
                aria-labelledby={`category-heading-${category.id}`}
                className="scroll-mt-[9rem] pb-10 lg:scroll-mt-24"
              >
                <div className="mb-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 id={`category-heading-${category.id}`} className="min-w-0 break-words font-display text-2xl leading-tight text-sofra-teal sm:text-3xl">{category.name}</h2>
                    <p className="shrink-0 text-sm tabular-nums text-sofra-muted">{dishCountLabel(category.products.filter((product) => !isSoldOut(product)).length, category.products.filter(isSoldOut).length)}</p>
                  </div>
                  {category.description && <p className="mt-1 max-w-2xl text-sm leading-6 text-sofra-muted">{category.description}</p>}
                </div>
                <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  {category.products.map((product) => <ProductCard
                    key={product.id}
                    product={product}
                    onOpen={() => setSelected({ product, categoryName: category.name })}
                    onQuickAdd={() => quickAdd(product, category.name)}
                  />)}
                </ul>
              </section>)}
              <p className="border-t border-sofra-line pt-5 text-sm leading-6 text-sofra-muted">
                Prices and availability are set by the restaurant. If you have an allergy, please check with the restaurant before you order.
              </p>
            </>}
            <div className="mt-8 lg:hidden">
              <BranchPickupCard branch={menu.branch} idPrefix="footer" />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile: the cart stays one tap away, and adding a dish visibly changes it. Sticky inside main, so it never covers the footer. */}
      {cart.count > 0 && <div className="sticky bottom-0 z-30 border-t border-sofra-line bg-sofra-field pb-[env(safe-area-inset-bottom)] shadow-sofra-lg lg:hidden">
        <div className="sofra-container py-3">
          <Link to="/cart" aria-label={`View cart, ${cart.count} ${cart.count === 1 ? 'item' : 'items'}, ${euro(estimatedSubtotal(cart.cart))}`} className={buttonStyles({ variant: 'primary', className: 'w-full tabular-nums' })}>
            View cart · {cart.count} {cart.count === 1 ? 'item' : 'items'} · {euro(estimatedSubtotal(cart.cart))}
          </Link>
        </div>
      </div>}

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
          title="That menu link isn’t valid."
          description="Choose a restaurant from the list instead."
          action={<Link to="/menu" className={buttonStyles({ variant: 'primary' })}>See all restaurants</Link>}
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
