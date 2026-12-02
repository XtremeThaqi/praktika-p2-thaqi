import {
  connectionDescription,
  connectionLabel,
  type ConnectionState,
} from '../lib/realtime-state'

const TONE: Record<ConnectionState, string> = {
  connected: 'border-sofra-success/25 bg-sofra-success-soft text-sofra-success',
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

export function ConnectionStatus({ state, className = '' }: { state: ConnectionState; className?: string }) {
  return <p role="status" aria-live="polite" className={`inline-flex items-center gap-2 border px-3 py-1.5 text-xs font-semibold ${TONE[state]} ${className}`}>
    <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT[state]}`} />
    <span className="whitespace-nowrap">Live updates: {connectionLabel(state)}</span>
    <span className="sr-only">{connectionDescription(state)}</span>
  </p>
}
