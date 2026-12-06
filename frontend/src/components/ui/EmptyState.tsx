import type { ReactNode } from 'react'

type Props = {
  eyebrow?: string
  title: string
  description?: ReactNode
  action?: ReactNode
  surface?: 'light' | 'dark'
  as?: 'h1' | 'h2' | 'h3'
  className?: string
}

export function EmptyState({ eyebrow, title, description, action, surface = 'light', as = 'h2', className = '' }: Props) {
  const Heading = as
  const dark = surface === 'dark'
  return (
    <div className={`rounded-sofra-lg border border-dashed p-8 sm:p-12 ${dark ? 'border-sofra-on-teal/25 bg-sofra-on-teal/5 text-sofra-on-teal' : 'border-sofra-line bg-sofra-paper text-sofra-ink'} ${className}`}>
      {eyebrow && <p className={`text-sm font-semibold ${dark ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{eyebrow}</p>}
      <Heading className={`${eyebrow ? 'mt-3' : ''} font-display text-2xl leading-tight ${dark ? 'text-sofra-on-teal' : 'text-sofra-teal'} sm:text-3xl`}>{title}</Heading>
      {description && <div className={`mt-3 max-w-xl text-sm leading-6 ${dark ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{description}</div>}
      {action && <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div>}
    </div>
  )
}
