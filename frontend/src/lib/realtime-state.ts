export type ConnectionState = 'connected' | 'reconnecting' | 'offline' | 'unconfigured'

export const CONNECTION_LABELS: Record<ConnectionState, string> = {
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
  unconfigured: 'Updates unavailable',
}

export const CONNECTION_DESCRIPTIONS: Record<ConnectionState, string> = {
  connected: 'Live order updates are connected. Saved state is still reloaded whenever the connection returns.',
  reconnecting: 'Trying to restore live order updates. The last loaded order state remains visible.',
  offline: 'Live order updates are offline. The last loaded order state remains visible until the connection returns.',
  unconfigured: 'Live updates are not configured for this environment. Use the refresh control to load the latest saved state.',
}

export function connectionLabel(state: ConnectionState): string {
  return CONNECTION_LABELS[state]
}

export function connectionDescription(state: ConnectionState): string {
  return CONNECTION_DESCRIPTIONS[state]
}

/** Map the transport states reported by Echo/Pusher to the labels Sofra shows. */
export function connectionStateForTransport(status: string): ConnectionState {
  switch (status) {
    case 'connected':
      return 'connected'
    case 'connecting':
    case 'reconnecting':
    case 'failed':
      return 'reconnecting'
    case 'disconnected':
      return 'offline'
    default:
      return 'reconnecting'
  }
}

/**
 * Sequence API refreshes so a slower, older response can never overwrite the
 * result of a newer request (including a reconnect-triggered refresh).
 */
export function createLatestRequestGuard() {
  let latest = 0
  return {
    begin(): number {
      latest += 1
      return latest
    },
    isCurrent(request: number): boolean {
      return request === latest
    },
    invalidate(): void {
      latest += 1
    },
  }
}

export type Unsubscribe = () => void

/**
 * Share one transport subscription per channel between any number of
 * listeners. This keeps duplicate events from creating duplicate websocket
 * subscriptions when React effects re-run.
 */
export function createSubscriptionHub<Payload>(
  join: (key: string, dispatch: (payload: Payload) => void) => Unsubscribe,
): (key: string, listener: (payload: Payload) => void) => Unsubscribe {
  const entries = new Map<string, { count: number; listeners: Set<(payload: Payload) => void>; stop: Unsubscribe }>()

  return (key, listener) => {
    let entry = entries.get(key)
    if (!entry) {
      const listeners = new Set<(payload: Payload) => void>()
      const stop = join(key, (payload) => listeners.forEach((callback) => callback(payload)))
      entry = { count: 0, listeners, stop }
      entries.set(key, entry)
    }

    entry.count += 1
    entry.listeners.add(listener)

    let released = false
    return () => {
      if (released) return
      released = true
      const current = entries.get(key)
      if (!current) return
      current.listeners.delete(listener)
      current.count -= 1
      if (current.count <= 0) {
        current.stop()
        entries.delete(key)
      }
    }
  }
}
