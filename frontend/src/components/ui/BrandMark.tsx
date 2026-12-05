import { Link } from 'react-router-dom'

type Props = {
  surface?: 'light' | 'dark'
  linkToHome?: boolean
  className?: string
}

/**
 * The Sofra wordmark. The square monogram is the only decorative mark used in
 * customer navigation, keeping the identity consistent across light and dark
 * surfaces.
 */
export function BrandMark({ surface = 'light', linkToHome = true, className = '' }: Props) {
  const dark = surface === 'dark'
  const content = (
    <>
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sofra bg-sofra-paprika font-display text-lg leading-none text-sofra-on-paprika"
      >
        S
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={`font-display text-xl leading-none tracking-[0.18em] ${dark ? 'text-sofra-ivory' : 'text-sofra-teal'}`}>
          SOFRA
        </span>
        <span className={`mt-1 hidden text-[0.55rem] font-semibold uppercase leading-none tracking-[0.28em] sm:block ${dark ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>
          Restaurant pickup
        </span>
      </span>
    </>
  )

  const classes = `inline-flex items-center gap-3 rounded-sofra transition-colors duration-200 ${className}`
  if (!linkToHome) return <span className={classes}>{content}</span>
  return (
    <Link to="/" aria-label="Sofra home" className={classes}>
      {content}
    </Link>
  )
}
