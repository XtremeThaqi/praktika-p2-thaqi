import {
  connectionDescription,
  connectionLabel,
  type ConnectionState,
} from '../lib/realtime-state'

const TONE: Record<ConnectionState, string> = {
  connected: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  reconnecting: 'border-amber-200 bg-amber-50 text-amber-900',
  offline: 'border-red-200 bg-red-50 text-red-900',
  unconfigured: 'border-stone-200 bg-stone-50 text-stone-800',
}

const DOT: Record<ConnectionState, string> = {
  connected: 'bg-emerald-600',
  reconnecting: 'bg-amber-500',
  offline: 'bg-red-600',
  unconfigured: 'bg-stone-400',
}

export function ConnectionStatus({ state, className = '' }: { state: ConnectionState; className?: string }) {
  return <p role="status" aria-live="polite" className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${TONE[state]} ${className}`}>
    <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${DOT[state]}`} />
    <span className="font-semibold">Live updates: {connectionLabel(state)}</span>
    <span className="sr-only">{connectionDescription(state)}</span>
  </p>
}
