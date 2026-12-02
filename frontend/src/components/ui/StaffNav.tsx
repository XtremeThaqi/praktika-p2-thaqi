import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export type StaffNavItem = {
  label: string
  to: string
  active?: boolean
}

type Props = {
  items: StaffNavItem[]
  label?: string
  trailing?: ReactNode
}

/**
 * The shared horizontal workspace navigation used by manager, kitchen, pickup
 * and platform-administrator pages.
 */
export function StaffNav({ items, label = 'Workspace', trailing }: Props) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3 border-b border-sofra-line pb-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {items.map((item) => item.active ? (
          <span key={item.label} aria-current="page" className="inline-flex min-h-11 items-center border-b-2 border-sofra-burgundy text-xs font-semibold uppercase tracking-[0.14em] text-sofra-teal">
            {item.label}
          </span>
        ) : (
          <Link key={item.label} to={item.to} className="inline-flex min-h-11 items-center text-xs font-semibold uppercase tracking-[0.14em] text-sofra-muted transition-colors duration-200 hover:text-sofra-burgundy">
            {item.label}
          </Link>
        ))}
      </div>
      {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
    </nav>
  )
}
