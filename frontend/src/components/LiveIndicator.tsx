import type { LiveIndicator as LiveState } from '../lib/order-tracking'

/**
 * A small "Live" mark while updates are connected. Short drops stay silent;
 * a longer one says it is reconnecting; only when retrying has not worked is
 * a refresh offered.
 */
export function LiveIndicator({ state, onDark = false, refreshing, onRefresh }: {
  state: LiveState
  onDark?: boolean
  refreshing: boolean
  onRefresh: () => void
}) {
  const refresh = <button type="button" onClick={onRefresh} disabled={refreshing} className={`font-semibold underline underline-offset-4 disabled:opacity-70 ${onDark ? 'text-sofra-on-teal' : 'text-sofra-paprika-text'}`}>
    {refreshing ? 'Refreshing' : 'Refresh'}
  </button>

  return <p role="status" aria-live="polite" className={`inline-flex min-h-6 items-center gap-2 text-xs ${onDark ? 'text-sofra-on-teal' : 'text-sofra-ink'}`}>
    {state === 'live' && <>
      <span aria-hidden="true" className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full rounded-full bg-sofra-success opacity-60 motion-safe:animate-ping" />
        <span className={`relative inline-flex h-2 w-2 rounded-full ${onDark ? 'bg-sofra-saffron' : 'bg-sofra-success'}`} />
      </span>
      <span className="font-semibold">Live</span>
      <span className="sr-only">: this page updates by itself.</span>
    </>}
    {state === 'reconnecting' && <>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full border ${onDark ? 'border-sofra-on-teal' : 'border-sofra-warning'}`} />
      <span className={onDark ? '' : 'text-sofra-warning'}>Reconnecting</span>
    </>}
    {state === 'failed' && <><span>Not updating</span>{refresh}</>}
    {state === 'unavailable' && refresh}
  </p>
}
