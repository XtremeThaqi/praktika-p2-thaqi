import { useState } from 'react'

type Props = {
  imageUrl: string | null
  name: string
  className?: string
  decorative?: boolean
  eager?: boolean
  fallback?: boolean
  /**
   * Fill a positioned parent (`absolute inset-0`) instead of taking part in
   * normal flow. The caller owns the layout decision so no positioning class
   * is hardcoded onto every usage.
   */
  fill?: boolean
}

function PlateGlyph() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.1">
      <circle cx="16" cy="16" r="10.5" />
      <circle cx="16" cy="16" r="6.5" />
      <path d="M16 5.5v20.5M5.5 16h21" opacity="0.28" />
    </svg>
  )
}

/**
 * Displays only real persisted product media. A missing or broken file falls
 * back to a neutral Sofra plate mark — never a stock photograph, a grey box or
 * a random initial letter.
 */
export function ProductMedia({ imageUrl, name, className = '', decorative = false, eager = false, fallback = true, fill = false }: Props) {
  const [attemptedUrl, setAttemptedUrl] = useState(imageUrl)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(imageUrl ? 'loading' : 'failed')

  // Reset the load state when the source prop changes, during render rather
  // than in an effect so the fallback never flickers between renders.
  if (attemptedUrl !== imageUrl) {
    setAttemptedUrl(imageUrl)
    setStatus(imageUrl ? 'loading' : 'failed')
  }

  const positioning = fill ? 'absolute inset-0' : 'relative'

  if (!imageUrl || status === 'failed') {
    if (!fallback) return null
    return (
      <span
        aria-hidden="true"
        className={`${className} ${positioning} flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-sofra-teal-soft text-sofra-teal/40`}
      >
        <PlateGlyph />
        <span className="font-display text-[0.6rem] uppercase leading-none tracking-[0.24em] text-sofra-teal/45">Sofra</span>
      </span>
    )
  }

  return (
    <span className={`${className} ${positioning} block overflow-hidden bg-sofra-teal-soft/40`}>
      {status === 'loading' && <span aria-hidden="true" className="absolute inset-0 motion-reduce:animate-none animate-pulse bg-sofra-teal-soft/60" />}
      <img
        src={imageUrl}
        alt={decorative ? '' : name}
        aria-hidden={decorative || undefined}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={() => setStatus('ready')}
        onError={() => setStatus('failed')}
        className={`h-full w-full object-cover transition-opacity duration-200 motion-reduce:transition-none ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
      />
    </span>
  )
}
