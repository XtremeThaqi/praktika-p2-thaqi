import type { ReactNode } from 'react'
import { phoneHref, type PublicOpeningHour } from '../lib/public-menu'
import { directionsHref } from '../lib/order-tracking'
import { groupOpeningHours, hasUnlistedWeekday, needsTimeZoneNote, openingState } from '../lib/restaurant-hours'

/** The branch fields the card uses; the public menu and the order detail both provide them. */
export type PickupBranch = {
  name: string
  city: string
  timezone: string
  address_line_1?: string | null
  address_line_2?: string | null
  postal_code?: string | null
  contact_phone?: string | null
  opening_hours?: Array<Pick<PublicOpeningHour, 'weekday' | 'opens_at' | 'closes_at' | 'closes_next_day'>> | null
}

/**
 * Where and when to collect: address, directions, phone and saved opening
 * hours. Missing details are said plainly or left out, never filled in.
 */
export function BranchPickupCard({ branch, idPrefix, title, subtitle, instructions, showOpenState = false, wide = false, children }: {
  branch: PickupBranch
  idPrefix: string
  title?: string
  subtitle?: string
  /** The branch's own pickup instructions, shown first when present. */
  instructions?: string | null
  showOpenState?: boolean
  /** Place the address and the opening hours side by side from the sm breakpoint. */
  wide?: boolean
  children?: ReactNode
}) {
  const hours = branch.opening_hours ?? []
  const groups = groupOpeningHours(hours)
  const phone = branch.contact_phone?.trim() || null
  const street = branch.address_line_1?.trim() || null
  const directions = directionsHref(branch)
  const opening = showOpenState && hours.length > 0 ? openingState(hours, branch.timezone) : null
  const note = instructions?.trim() || null
  const footnotes = [
    needsTimeZoneNote(branch.timezone) ? `Times are local to the branch (${branch.timezone}).` : null,
    hasUnlistedWeekday(hours) ? 'Days not listed are closed.' : null,
  ].filter(Boolean).join(' ')

  return (
    <section className="rounded-sofra border border-sofra-line bg-sofra-field p-5" aria-labelledby={`${idPrefix}-branch-details`}>
      <h2 id={`${idPrefix}-branch-details`} className="font-display text-lg text-sofra-teal">{title ?? `Pickup at ${branch.name}`}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-sofra-muted">{subtitle}</p>}
      {opening && opening.state !== 'unknown' && <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-sofra-ink">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${opening.state === 'open' ? 'bg-sofra-success' : 'border border-sofra-muted'}`} />
        {opening.label}
      </p>}
      {note && <p className="mt-3 rounded-sofra bg-sofra-ivory p-3 text-sm leading-6 text-sofra-ink">{note}</p>}
      <div className={wide ? 'sm:grid sm:grid-cols-2 sm:gap-x-8' : undefined}>
      <div>
      <address className="mt-3 text-sm not-italic leading-6 text-sofra-ink">
        {street ?? <span className="text-sofra-muted">Street address not listed</span>}
        {branch.address_line_2 && <><br />{branch.address_line_2}</>}
        <br />{branch.postal_code ? `${branch.postal_code} ` : ''}{branch.city}
      </address>
      {(directions || phone) && <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {directions && <a href={directions} target="_blank" rel="noopener noreferrer" className="sofra-link">Get directions<span className="sr-only"> (opens a map in a new tab)</span></a>}
        {phone && <a href={`tel:${phoneHref(phone)}`} className="sofra-link">Call {phone}</a>}
      </p>}
      </div>

      {/* A container, so the hours stack by the card's own width, not the viewport's. */}
      <div className="@container">
      <h3 className={`mt-5 text-sm font-semibold text-sofra-ink${wide ? ' sm:mt-3' : ''}`}>Opening hours</h3>
      {groups.length > 0 ? <>
        <dl className="mt-2 max-w-xs space-y-2 text-sm leading-5 @min-[17rem]:space-y-1.5">
          {groups.map((group) => <div key={group.label} className="@min-[17rem]:flex @min-[17rem]:items-baseline @min-[17rem]:justify-between @min-[17rem]:gap-x-4">
            <dt className="text-sofra-muted"><span aria-hidden="true">{group.shortLabel}</span><span className="sr-only">{group.label}</span></dt>
            <dd className="tabular-nums text-sofra-ink @min-[17rem]:text-right">{group.ranges}</dd>
          </div>)}
        </dl>
        {footnotes && <p className="mt-3 text-xs leading-5 text-sofra-muted">{footnotes}</p>}
      </> : <p className="mt-2 text-sm leading-5 text-sofra-muted">This restaurant has not listed its opening hours.</p>}
      </div>
      </div>
      {children}
    </section>
  )
}
