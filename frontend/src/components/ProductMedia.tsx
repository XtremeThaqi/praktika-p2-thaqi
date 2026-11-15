import { useState } from 'react'

type Props = {
  imageUrl: string | null
  name: string
  className?: string
  decorative?: boolean
  eager?: boolean
  fallback?: boolean
}

/**
 * Displays only real persisted product media. A missing or broken file falls back
 * to a typographic treatment rather than a stock photograph.
 */
export function ProductMedia({ imageUrl, name, className = '', decorative = false, eager = false, fallback = true }: Props) {
  const [failed, setFailed] = useState(false)
  const initial = name.trim().charAt(0).toLocaleUpperCase() || 'S'

  if (!imageUrl || failed) {
    if (!fallback) return null
    return (
      <span
        aria-hidden="true"
        className={`${className} flex items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(251,191,36,0.18),transparent_55%),linear-gradient(145deg,#221c16,#100d0b)]`}
      >
        <span className="font-display text-5xl text-amber-200/45 sm:text-6xl">{initial}</span>
      </span>
    )
  }

  return (
    <img
      src={imageUrl}
      alt={decorative ? '' : name}
      aria-hidden={decorative || undefined}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  )
}
