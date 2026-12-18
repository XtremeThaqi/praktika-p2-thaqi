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

/**
 * Transports pusher-js may use. With TLS it still opens its socket through the
 * transport named "ws" (as wss://), so listing only "wss" leaves it with nothing
 * to connect with. "ws" never falls back to an unencrypted socket while TLS is on.
 */
export function enabledTransportsFor(scheme: 'http' | 'https'): Array<'ws' | 'wss'> {
  return scheme === 'https' ? ['ws', 'wss'] : ['ws']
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

/**
 * A refresh is required only when the transport has actually returned from a
 * non-connected state. The first observed state is the page's initial load, so
 * it must not trigger a second fetch.
 */
export function didReconnect(previous: ConnectionState | null, next: ConnectionState): boolean {
  return previous !== null && previous !== 'connected' && next === 'connected'
}

/**
 * Only an event older than the highest version already observed can add no
 * information. An equal version is not stale: deadline and item changes keep
 * the current status version and must still trigger an authoritative refresh.
 */
export function isStaleOrderEvent(currentVersion: number, eventVersion: number): boolean {
  return eventVersion < currentVersion
}

/**
 * Decide whether the browser should explicitly ask the transport to reconnect.
 * The application's "reconnecting" label is only a description: pusher-js may
 * have stopped retrying after the network was lost, so returning online has to
 * start a real connection attempt. Repeated attempts are rate limited and a
 * healthy or unconfigured transport is never touched.
 */
export function shouldAttemptTransportReconnect(input: {
  online: boolean
  state: ConnectionState
  lastAttemptAt: number | null
  now: number
  minimumIntervalMs?: number
}): boolean {
  if (!input.online) return false
  if (input.state === 'connected' || input.state === 'unconfigured') return false
  const interval = input.minimumIntervalMs ?? 2_000
  return input.lastAttemptAt === null || input.now - input.lastAttemptAt >= interval
}

export type CoalescedRunner = {
  /** Run now, or once more after the in-flight run finishes. */
  request: (task: () => void | Promise<void>) => void
  /** Drop queued work and ignore later requests (used on unmount). */
  dispose: () => void
  readonly busy: boolean
}

/**
 * Coalesce realtime-triggered reloads. A reconnect and several socket events
 * often arrive together; without this they start parallel authoritative reads
 * that can finish out of order. One run is allowed at a time and rapid
 * triggers collapse into a single follow-up run.
 */
export function createCoalescedRunner(onError?: (cause: unknown) => void): CoalescedRunner {
  let running = false
  let queued: (() => void | Promise<void>) | null = null
  let disposed = false

  async function run(task: () => void | Promise<void>): Promise<void> {
    if (disposed) return
    if (running) {
      queued = task
      return
    }
    running = true
    try {
      await task()
    } catch (cause) {
      onError?.(cause)
    } finally {
      running = false
      const next = queued
      queued = null
      if (next && !disposed) void run(next)
    }
  }

  return {
    request(task) {
      void run(task)
    },
    dispose() {
      disposed = true
      queued = null
    },
    get busy() {
      return running
    },
  }
}

export type Unsubscribe = () => void

/**
 * Share one transport subscription per channel between any number of
 * listeners. This keeps duplicate events from creating duplicate websocket
 * subscriptions when React effects re-run. A transport that throws while
 * joining is treated as temporarily unavailable: the page keeps working and
 * the next subscriber retries instead of reusing a dead entry.
 */
export function createSubscriptionHub<Payload>(
  join: (key: string, dispatch: (payload: Payload) => void) => Unsubscribe,
): (key: string, listener: (payload: Payload) => void) => Unsubscribe {
  const entries = new Map<string, { count: number; listeners: Set<(payload: Payload) => void>; stop: Unsubscribe }>()

  return (key, listener) => {
    let entry = entries.get(key)
    if (!entry) {
      const listeners = new Set<(payload: Payload) => void>()
      let stop: Unsubscribe
      try {
        stop = join(key, (payload) => listeners.forEach((callback) => callback(payload)))
      } catch {
        return () => {}
      }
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

/** How often staff order screens re-check the saved list while visible. */
export const STAFF_ORDERS_POLL_MS = 60_000

type VisibilitySource = {
  readonly visibilityState: string
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

type IntervalTimers = {
  setInterval(callback: () => void, ms: number): number
  clearInterval(id: number): void
}

/**
 * A fallback for missed live events: run `check` on an interval while the tab
 * is visible, and once when it becomes visible again. A hidden tab does no
 * work. The notification bell uses the same pattern.
 */
export function pollWhileVisible(
  check: () => void,
  intervalMs: number,
  source: VisibilitySource = document,
  timers: IntervalTimers = window,
): Unsubscribe {
  const visible = () => source.visibilityState === 'visible'
  const onVisibility = () => { if (visible()) check() }
  source.addEventListener('visibilitychange', onVisibility)
  const timer = timers.setInterval(() => { if (visible()) check() }, intervalMs)
  return () => {
    source.removeEventListener('visibilitychange', onVisibility)
    timers.clearInterval(timer)
  }
}
