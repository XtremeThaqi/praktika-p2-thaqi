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

/**
 * An illustrated place setting in the Sofra palette: a plate seen from above
 * with fork and knife. It stands in for a missing photo and never pretends to
 * show the actual dish.
 */
export function PlateIllustration({ className = 'h-[62%] max-h-40 w-auto min-h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true" className={className} fill="none">
      <path d="M22 18v16c0 3 2 5 4 5v25" stroke="var(--color-sofra-teal)" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
      <path d="M18 18v12M26 18v12" stroke="var(--color-sofra-teal)" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
      <path d="M98 64V18c-5 3-7 10-7 18 0 4 2 6 7 6" stroke="var(--color-sofra-teal)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      <circle cx="60" cy="40" r="27" fill="var(--color-sofra-paper)" stroke="var(--color-sofra-line-strong)" strokeWidth="1.5" />
      <circle cx="60" cy="40" r="19" stroke="var(--color-sofra-line)" strokeWidth="1.5" />
      <ellipse cx="51" cy="35" rx="9" ry="4.2" transform="rotate(-35 51 35)" fill="var(--color-sofra-teal)" opacity="0.35" />
      <path d="M45 39.5 57 30.5" stroke="var(--color-sofra-teal)" strokeWidth="1" opacity="0.45" />
      <circle cx="66" cy="44" r="7" fill="var(--color-sofra-paprika)" opacity="0.85" />
      <circle cx="66" cy="44" r="4.2" stroke="var(--color-sofra-paper)" strokeWidth="1" opacity="0.7" />
      <circle cx="57" cy="49" r="5.5" fill="var(--color-sofra-saffron)" />
      <circle cx="70" cy="34.5" r="4" fill="var(--color-sofra-saffron)" opacity="0.8" />
    </svg>
  )
}

/**
 * Displays only real persisted product media. A missing or broken file falls
 * back to an illustrated place setting — never a stock photograph, a grey box
 * or a random initial letter.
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
        data-media-placeholder=""
        className={`${className} ${positioning} flex items-center justify-center overflow-hidden bg-sofra-sand`}
      >
        <PlateIllustration />
      </span>
    )
  }

  return (
    <span className={`${className} ${positioning} block overflow-hidden bg-sofra-sand`}>
      {status === 'loading' && <span aria-hidden="true" className="absolute inset-0 motion-reduce:animate-none animate-pulse bg-sofra-ivory-deep" />}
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
