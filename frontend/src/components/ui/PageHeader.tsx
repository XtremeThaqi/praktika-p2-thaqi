import type { ReactNode, Ref } from 'react'

type Props = {
  eyebrow?: string
  title: string
  description?: ReactNode
  actions?: ReactNode
  meta?: ReactNode
  titleId?: string
}

/**
 * Shared page heading for operational surfaces. The title is always focusable
 * so route changes and manager dialogs can return focus to it predictably.
 */
export function PageHeader({ eyebrow, title, description, actions, meta, titleId }: Props) {
  return (
    <div className="flex flex-col gap-5 border-b border-sofra-line pb-7 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="text-sm font-semibold text-sofra-burgundy">{eyebrow}</p>}
        <h1 id={titleId} tabIndex={-1} className="mt-2 break-words font-display text-3xl leading-tight text-sofra-teal outline-none sm:text-4xl">
          {title}
        </h1>
        {description && <div className="mt-3 max-w-2xl text-sm leading-6 text-sofra-muted">{description}</div>}
        {meta && <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-sofra-muted">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-start gap-3">{actions}</div>}
    </div>
  )
}

type SectionHeaderProps = {
  title: string
  description?: ReactNode
  actions?: ReactNode
  eyebrow?: string
  id?: string
  as?: 'h2' | 'h3'
  /** Makes the heading focusable, for a screen that moves the reader to it. */
  headingRef?: Ref<HTMLHeadingElement>
}

export function SectionHeader({ title, description, actions, eyebrow, id, as = 'h2', headingRef }: SectionHeaderProps) {
  const Heading = as
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-sm font-semibold text-sofra-muted">{eyebrow}</p>}
        <Heading ref={headingRef} id={id} tabIndex={headingRef ? -1 : undefined} className={`${eyebrow ? 'mt-1.5' : ''} scroll-mt-24 font-display text-xl leading-tight text-sofra-teal outline-none sm:text-2xl`}>{title}</Heading>
        {description && <div className="mt-1.5 text-sm leading-6 text-sofra-muted">{description}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
