import { Link } from 'react-router-dom'
import { demoSite, isDemoStaffBranch } from '../lib/demo'
import type { PublicBranchSummary } from '../lib/public-menu'
import { openingState } from '../lib/restaurant-hours'
import { ProductMedia } from './ProductMedia'

function PinIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M8 14.5s4.5-4.2 4.5-8a4.5 4.5 0 1 0-9 0c0 3.8 4.5 8 4.5 8Z" strokeLinejoin="round" />
      <circle cx="8" cy="6.5" r="1.6" />
    </svg>
  )
}

function dishCount(count: number) {
  return `${count} ${count === 1 ? 'dish' : 'dishes'}`
}

/** "Open now · until 17:00", "Open 24 hours" or "Closed now"; null when the hours are not known. */
function opening(branch: PublicBranchSummary) {
  const hours = branch.opening_hours ?? []
  const state = hours.length > 0 && branch.timezone ? openingState(hours, branch.timezone) : null
  return state && state.state !== 'unknown' ? { open: state.state === 'open', label: state.label } : null
}

/**
 * One restaurant branch in a directory: a dish photo from its menu (or the
 * plate illustration when it has none), its open or closed state on the photo,
 * business category, name, area and city, description and dish count. The
 * whole card is the link to the menu.
 */
export function RestaurantCard({ branch }: { branch: PublicBranchSummary }) {
  const state = opening(branch)
  const closed = state?.open === false
  const liveDemo = demoSite && isDemoStaffBranch(branch.restaurant.slug, branch.slug)
  return (
    <Link
      to={`/menu/${branch.id}`}
      className="group relative flex h-full flex-col overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field shadow-sofra-sm transition duration-200 hover:-translate-y-0.5 hover:border-sofra-teal hover:shadow-sofra focus-visible:border-sofra-teal motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className={`relative block aspect-video shrink-0 overflow-hidden border-b border-sofra-line transition duration-200 motion-reduce:transition-none ${closed ? 'opacity-75 saturate-50' : ''}`}>
        <ProductMedia imageUrl={branch.cover_image_url ?? null} name="" decorative fill className="transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
      </span>
      <span className="flex flex-1 flex-col p-4 sm:p-5">
        {branch.restaurant.business_category && <span className="mb-1 block text-sm text-sofra-muted">{branch.restaurant.business_category.name}</span>}
        <span className={`block break-words font-display text-xl leading-tight transition-colors duration-200 group-hover:text-sofra-paprika-text sm:text-2xl ${closed ? 'text-sofra-teal/80' : 'text-sofra-teal'}`}>
          {branch.restaurant.name}
        </span>
        <span className="mt-1 flex items-start gap-1.5 text-sm text-sofra-ink">
          <PinIcon />
          <span className="min-w-0">{branch.name}, {branch.city}</span>
        </span>
        {branch.restaurant.description && <span className="mt-2 line-clamp-2 text-sm leading-6 text-sofra-muted">{branch.restaurant.description}</span>}
        <span aria-hidden="true" className="block min-h-3 flex-1" />
        {liveDemo && <span className="mb-2 inline-flex w-fit items-center rounded-full bg-sofra-saffron/25 px-2.5 py-1 text-xs font-semibold text-sofra-ink">Try the live demo here</span>}
        <span className="text-sm tabular-nums text-sofra-muted">{dishCount(branch.available_products_count)}</span>
      </span>
      {/* After the text in reading order, shown over the photo. */}
      {state && <span className={`absolute left-3 top-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sofra-sm ${state.open ? 'bg-sofra-paper text-sofra-ink' : 'bg-sofra-paper/90 text-sofra-muted'}`}>
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${state.open ? 'bg-sofra-success' : 'border border-sofra-muted'}`} />
        <span className="truncate">{state.label}</span>
      </span>}
    </Link>
  )
}

/**
 * Each bar takes the height of the RestaurantCard line it stands for (category,
 * name, area, two description lines, dish count), so a list keeps its height
 * when the cards arrive and the content below it doesn't move.
 */
export function RestaurantCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col overflow-hidden rounded-sofra border border-sofra-line bg-sofra-field motion-reduce:animate-none animate-pulse">
      <span className="block aspect-video shrink-0 border-b border-sofra-line bg-sofra-sand" />
      <span className="flex flex-1 flex-col p-4 sm:p-5">
        <span className="mb-1.5 mt-0.5 block h-4 w-1/4 rounded-sofra-sm bg-sofra-sand/70" />
        <span className="block h-[1lh] w-2/3 rounded-sofra-sm bg-sofra-sand text-xl leading-tight sm:text-2xl" />
        <span className="mb-0.5 mt-1.5 block h-4 w-1/2 rounded-sofra-sm bg-sofra-sand/70" />
        <span className="mt-3 block h-4 w-full rounded-sofra-sm bg-sofra-sand/60" />
        <span className="mb-1 mt-2 block h-4 w-3/4 rounded-sofra-sm bg-sofra-sand/60" />
        <span className="block min-h-3 flex-1" />
        <span className="my-0.5 block h-4 w-1/4 rounded-sofra-sm bg-sofra-sand/70" />
      </span>
    </div>
  )
}
