import type { ReactNode } from 'react'
import type { StatusTone } from '../../lib/status-tone'

const toneClasses: Record<StatusTone, string> = {
  neutral: 'border-sofra-line bg-sofra-sand/40 text-sofra-ink',
  info: 'border-sofra-teal/25 bg-sofra-teal-soft text-sofra-teal',
  success: 'border-sofra-success/25 bg-sofra-success-soft text-sofra-success',
  warning: 'border-sofra-warning/25 bg-sofra-warning-soft text-sofra-warning',
  danger: 'border-sofra-error/25 bg-sofra-error-soft text-sofra-error',
}

export function StatusBadge({ tone = 'neutral', children, className = '' }: { tone?: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-sofra-sm border px-2.5 py-1 text-[0.62rem] font-semibold uppercase leading-none tracking-[0.14em] ${toneClasses[tone]} ${className}`}>
      {children}
    </span>
  )
}
