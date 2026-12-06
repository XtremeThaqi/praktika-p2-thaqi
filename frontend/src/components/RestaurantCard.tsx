import { Link } from 'react-router-dom'
import type { PublicBranchSummary } from '../lib/public-menu'
import { openingState } from '../lib/restaurant-hours'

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

/** "Open now · until 17:00", "Open 24 hours" or "Closed now"; nothing when the hours are not known. */
function OpenState({ branch }: { branch: PublicBranchSummary }) {
  const hours = branch.opening_hours ?? []
  const opening = hours.length > 0 && branch.timezone ? openingState(hours, branch.timezone) : null
  if (!opening || opening.state === 'unknown') return null
  const open = opening.state === 'open'
  return (
    <span className={`mt-2 inline-flex items-center gap-2 text-sm ${open ? 'font-semibold text-sofra-ink' : 'text-sofra-muted'}`}>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${open ? 'bg-sofra-success' : 'border border-sofra-muted'}`} />
      {opening.label}
    </span>
  )
}

/**
 * One restaurant branch in a directory. Shows only what the public branch list
 * returns: business category, names, city, street address, whether it is open
 * by its own hours, description and dish count. No imagery: the list has none.
 */
export function RestaurantCard({ branch }: { branch: PublicBranchSummary }) {
  return (
    <Link
      to={`/menu/${branch.id}`}
      className="group flex h-full flex-col rounded-sofra border border-sofra-line bg-sofra-field p-4 shadow-sofra-sm transition-colors duration-200 hover:border-sofra-teal sm:p-6"
    >
      {branch.restaurant.business_category && <span className="mb-1 block text-sm text-sofra-muted">{branch.restaurant.business_category.name}</span>}
      <span className="block break-words font-display text-xl leading-tight text-sofra-teal transition-colors duration-200 group-hover:text-sofra-paprika-text sm:text-2xl">
        {branch.restaurant.name}
      </span>
      <span className="mt-1 flex items-start gap-1.5 text-sm text-sofra-ink">
        <PinIcon />
        <span className="min-w-0"><span className="font-medium">{branch.name}</span> · {branch.address_line_1}, {branch.city}</span>
      </span>
      <OpenState branch={branch} />
      {branch.restaurant.description && <span className="mt-2 line-clamp-2 text-sm leading-6 text-sofra-muted">{branch.restaurant.description}</span>}
      <span aria-hidden="true" className="block min-h-4 flex-1" />
      <span className="flex items-center justify-between gap-3 text-sm">
        <span className="tabular-nums text-sofra-muted">{dishCount(branch.available_products_count)}</span>
        <span className="font-semibold text-sofra-paprika-text">View menu <span aria-hidden="true">→</span></span>
      </span>
    </Link>
  )
}

/**
 * A compact restaurant line for the home page, where the restaurants are a
 * quick way in rather than the full directory: no description, one tap target.
 */
export function RestaurantRow({ branch }: { branch: PublicBranchSummary }) {
  return (
    <Link
      to={`/menu/${branch.id}`}
      className="group flex min-h-16 items-center gap-4 px-4 py-3.5 transition-colors duration-200 hover:bg-sofra-ivory sm:px-5"
    >
      <span className="min-w-0 flex-1">
        <span className="block break-words font-display text-lg leading-snug text-sofra-teal transition-colors duration-200 group-hover:text-sofra-paprika-text">{branch.restaurant.name}</span>
        <span className="mt-0.5 block text-sm text-sofra-muted"><span className="text-sofra-ink">{branch.name}</span> · {branch.address_line_1}, {branch.city}</span>
      </span>
      <span className="shrink-0 text-sm tabular-nums text-sofra-muted">{dishCount(branch.available_products_count)}</span>
      <span aria-hidden="true" className="shrink-0 text-sofra-paprika-text transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
    </Link>
  )
}

export function RestaurantRowSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-16 items-center gap-4 px-4 py-3.5 motion-reduce:animate-none animate-pulse sm:px-5">
      <span className="min-w-0 flex-1">
        <span className="block h-5 w-1/2 rounded-sofra-sm bg-sofra-sand" />
        <span className="mt-2 block h-3.5 w-2/3 rounded-sofra-sm bg-sofra-sand/70" />
      </span>
      <span className="block h-4 w-14 rounded-sofra-sm bg-sofra-sand/70" />
    </div>
  )
}

export function RestaurantCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col rounded-sofra border border-sofra-line bg-sofra-field p-4 motion-reduce:animate-none animate-pulse sm:p-6">
      <span className="block h-7 w-2/3 rounded-sofra-sm bg-sofra-sand" />
      <span className="mt-2 block h-4 w-1/2 rounded-sofra-sm bg-sofra-sand/70" />
      <span className="mt-3 block h-4 w-full rounded-sofra-sm bg-sofra-sand/60" />
      <span className="mt-2 block h-4 w-3/4 rounded-sofra-sm bg-sofra-sand/60" />
      <span className="mt-5 block h-4 w-1/2 rounded-sofra-sm bg-sofra-sand/70" />
    </div>
  )
}
