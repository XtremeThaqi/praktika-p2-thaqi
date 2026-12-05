import type { ReactNode } from 'react'
import { phoneHref, type PublicMenu } from '../lib/public-menu'
import { groupOpeningHours, openingState } from '../lib/restaurant-hours'

/**
 * Where and when to collect, from the branch's public menu response only:
 * address, phone and saved opening hours. Missing details are said plainly,
 * never filled in.
 */
export function BranchPickupCard({ menu, idPrefix, title, subtitle, showOpenState = false, wide = false, children }: {
  menu: PublicMenu
  idPrefix: string
  title?: string
  subtitle?: string
  showOpenState?: boolean
  /** Place the address and the opening hours side by side from the sm breakpoint. */
  wide?: boolean
  children?: ReactNode
}) {
  const groups = groupOpeningHours(menu.branch.opening_hours)
  const phone = menu.branch.contact_phone
  const opening = showOpenState ? openingState(menu.branch.opening_hours, menu.branch.timezone) : null

  return (
    <section className="rounded-sofra border border-sofra-line bg-sofra-field p-5" aria-labelledby={`${idPrefix}-branch-details`}>
      <h2 id={`${idPrefix}-branch-details`} className="font-display text-lg text-sofra-teal">{title ?? `Pickup at ${menu.branch.name}`}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-sofra-muted">{subtitle}</p>}
      {opening && opening.state !== 'unknown' && <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-sofra-ink">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${opening.state === 'open' ? 'bg-sofra-success' : 'border border-sofra-muted'}`} />
        {opening.label}
      </p>}
      <div className={wide ? 'sm:grid sm:grid-cols-2 sm:gap-x-8' : undefined}>
      <div>
      <address className="mt-3 text-sm not-italic leading-6 text-sofra-ink">
        {menu.branch.address_line_1}
        {menu.branch.address_line_2 && <><br />{menu.branch.address_line_2}</>}
        <br />{menu.branch.postal_code ? `${menu.branch.postal_code} ` : ''}{menu.branch.city}
      </address>
      {phone && <a href={`tel:${phoneHref(phone)}`} className="sofra-link mt-2 inline-block text-sm">{phone}</a>}
      </div>

      <div>
      <h3 className={`mt-5 text-sm font-semibold text-sofra-ink${wide ? ' sm:mt-3' : ''}`}>Opening hours</h3>
      {groups.length > 0 ? <>
        <dl className="mt-2 space-y-1.5 text-sm leading-5">
          {groups.map((group) => <div key={group.label} className="flex flex-wrap justify-between gap-x-3">
            <dt className="whitespace-nowrap text-sofra-muted">{group.label}</dt>
            <dd className="ml-auto text-right tabular-nums text-sofra-ink">{group.ranges}</dd>
          </div>)}
        </dl>
        <p className="mt-3 text-xs leading-5 text-sofra-muted">Local time ({menu.branch.timezone}). Days not listed are closed.</p>
      </> : <p className="mt-2 text-sm leading-5 text-sofra-muted">This restaurant has not listed its opening hours.</p>}
      </div>
      </div>
      {children}
    </section>
  )
}
