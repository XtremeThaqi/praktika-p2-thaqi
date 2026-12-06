type Props = {
  /** Public menu routes render on the dark teal surface. */
  dark?: boolean
}

/**
 * Route-level Suspense fallback. It keeps the surrounding layout in place,
 * reserves enough height to avoid a footer jump, and announces the pending
 * navigation without moving keyboard focus.
 */
export function RouteFallback({ dark = false }: Props) {
  const bar = dark ? 'bg-sofra-ivory/10' : 'bg-sofra-line/70'
  return (
    <div
      className={`sofra-container flex min-h-[55vh] flex-1 items-start py-16 sm:py-24 ${dark ? 'text-sofra-ivory' : 'text-sofra-ink'}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading page...</span>
      <div aria-hidden="true" className="w-full max-w-2xl animate-pulse motion-reduce:animate-none">
        <span className={`block h-2.5 w-24 ${bar}`} />
        <span className={`mt-6 block h-10 w-3/4 ${bar}`} />
        <span className={`mt-5 block h-4 w-full opacity-70 ${bar}`} />
        <span className={`mt-2 block h-4 w-2/3 opacity-70 ${bar}`} />
        <span className={`mt-8 block h-11 w-40 opacity-60 ${bar}`} />
      </div>
    </div>
  )
}
