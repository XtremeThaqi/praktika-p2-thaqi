import { useEffect, useRef } from 'react'
import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { buttonStyles } from './ui/buttonStyles'

function isChunkLoadFailure(error: unknown): boolean {
  const message = error instanceof Error
    ? error.message
    : isRouteErrorResponse(error)
      ? String(error.data ?? error.statusText)
      : String(error)
  return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|chunkloaderror/i.test(message)
}

/**
 * Last-resort route boundary for render errors and failed lazy chunks. A
 * deploy can replace hashed chunks while a tab is open; that is recoverable by
 * reloading, so it gets a specific explanation instead of a blank screen.
 */
export function RouteError() {
  const error = useRouteError()
  const chunkFailure = isChunkLoadFailure(error)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => { headingRef.current?.focus() }, [])

  return (
    <main className="sofra-container flex min-h-screen flex-1 flex-col justify-center py-20 text-sofra-ink">
      <p className="text-sm font-semibold text-sofra-paprika-text">{chunkFailure ? 'Update available' : 'Something went wrong'}</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-4 max-w-3xl font-display text-4xl leading-tight text-sofra-teal outline-none sm:text-5xl">
        {chunkFailure ? 'This page needs to be reloaded' : 'This page could not be shown'}
      </h1>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-sofra-muted sm:text-base">
        {chunkFailure
          ? 'A newer version of Sofra may have been published while this tab was open. Reloading loads the current files; nothing in your cart is lost.'
          : 'The page stopped before it could finish loading. Try again, or return to the menus and continue from there.'}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={buttonStyles()}
        >
          Reload page
        </button>
        <Link to="/menu" className={buttonStyles({ variant: 'secondary' })}>
          Browse menus
        </Link>
        <Link to="/" className={buttonStyles({ variant: 'text' })}>
          Return home
        </Link>
      </div>
    </main>
  )
}
