import {
  connectionDescription,
  connectionLabel,
  type ConnectionState,
} from '../lib/realtime-state'

const TONE: Record<Exclude<ConnectionState, 'connected'>, string> = {
  reconnecting: 'border-sofra-warning/25 bg-sofra-warning-soft text-sofra-warning',
  offline: 'border-sofra-error/25 bg-sofra-error-soft text-sofra-error',
  unconfigured: 'border-sofra-line bg-sofra-sand/40 text-sofra-ink/75',
}

const DOT: Record<ConnectionState, string> = {
  connected: 'bg-sofra-success',
  reconnecting: 'bg-sofra-warning',
  offline: 'bg-sofra-error',
  unconfigured: 'bg-sofra-muted',
}

/** A small dot with "Live" while connected; a short message only once the connection is lost. */
export function ConnectionStatus({ state, className = '' }: { state: ConnectionState; className?: string }) {
  if (state === 'connected') {
    return <p role="status" aria-live="polite" className={`inline-flex items-center gap-1.5 text-xs font-semibold text-sofra-success ${className}`}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT.connected}`} />
      <span>{connectionLabel(state)}</span>
      <span className="sr-only">: {connectionDescription(state)}</span>
    </p>
  }
  return <p role="status" aria-live="polite" className={`inline-flex items-center gap-2 border px-3 py-1.5 text-xs font-semibold ${TONE[state]} ${className}`}>
    <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT[state]}`} />
    <span>{connectionDescription(state)}</span>
  </p>
}
