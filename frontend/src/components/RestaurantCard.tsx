import { Link } from 'react-router-dom'
import type { PublicBranchSummary } from '../lib/public-menu'

function PinIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M8 14.5s4.5-4.2 4.5-8a4.5 4.5 0 1 0-9 0c0 3.8 4.5 8 4.5 8Z" strokeLinejoin="round" />
      <circle cx="8" cy="6.5" r="1.6" />
    </svg>
  )
}

/**
 * One restaurant branch in a directory. Shows only what the public branch list
 * returns: names, city, street address, description and dish count. No hours,
 * open status, cuisine or imagery, because the list does not provide them.
 */
export function RestaurantCard({ branch }: { branch: PublicBranchSummary }) {
  const count = branch.available_products_count
  return (
    <Link
      to={`/menu/${branch.id}`}
      className="group flex h-full flex-col rounded-sofra border border-sofra-line bg-sofra-field p-5 shadow-sofra-sm transition-colors duration-200 hover:border-sofra-teal sm:p-6"
    >
      <span className="block break-words font-display text-2xl leading-tight text-sofra-teal transition-colors duration-200 group-hover:text-sofra-paprika-text">
        {branch.restaurant.name}
      </span>
      <span className="mt-1 block text-sm font-medium text-sofra-ink">{branch.name}</span>
      {branch.restaurant.description && <span className="mt-3 line-clamp-2 block text-sm leading-6 text-sofra-muted">{branch.restaurant.description}</span>}
      <span className="mt-4 flex items-start gap-1.5 text-sm text-sofra-muted">
        <PinIcon />
        <span className="min-w-0">{branch.address_line_1}, {branch.city}</span>
      </span>
      <span aria-hidden="true" className="block min-h-5 flex-1" />
      <span className="flex items-center justify-between gap-3 border-t border-sofra-line pt-4 text-sm">
        <span className="tabular-nums text-sofra-muted">{count} {count === 1 ? 'dish' : 'dishes'}</span>
        <span className="font-semibold text-sofra-paprika-text">View menu <span aria-hidden="true">→</span></span>
      </span>
    </Link>
  )
}

export function RestaurantCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col rounded-sofra border border-sofra-line bg-sofra-field p-5 motion-reduce:animate-none animate-pulse sm:p-6">
      <span className="block h-7 w-2/3 rounded-sofra-sm bg-sofra-sand" />
      <span className="mt-2 block h-4 w-1/3 rounded-sofra-sm bg-sofra-sand/70" />
      <span className="mt-4 block h-4 w-full rounded-sofra-sm bg-sofra-sand/60" />
      <span className="mt-2 block h-4 w-3/4 rounded-sofra-sm bg-sofra-sand/60" />
      <span className="mt-6 block h-px w-full bg-sofra-line" />
      <span className="mt-4 block h-4 w-1/2 rounded-sofra-sm bg-sofra-sand/70" />
    </div>
  )
}
