/** An awake server answers well within this, so a longer wait means it is starting up. */
export const WAKE_NOTICE_AFTER_MS = 4_000

type Timers = { set: (run: () => void, ms: number) => unknown; clear: (timer: never) => void }

const browserTimers: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer) }

/**
 * Notices when the server takes unusually long to answer. Free hosting sleeps
 * after a quiet period and the first request then waits for it to start. As soon
 * as anything is answered the server is awake, and the notice goes away.
 */
export function createWakeTracker(timers: Timers = browserTimers) {
  const pending = new Map<symbol, unknown>()
  const listeners = new Set<(waking: boolean) => void>()
  let waking = false

  const publish = (next: boolean) => {
    if (waking === next) return
    waking = next
    listeners.forEach((listener) => listener(next))
  }

  return {
    /** Call when a request starts; call the returned function when it ends, whatever the result. */
    begin(): () => void {
      const request = Symbol('request')
      pending.set(request, timers.set(() => publish(true), WAKE_NOTICE_AFTER_MS))
      return () => {
        const timer = pending.get(request)
        if (!pending.delete(request)) return
        timers.clear(timer as never)
        publish(false)
      }
    },
    isWaking: () => waking,
    subscribe(listener: (waking: boolean) => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export const serverWake = createWakeTracker()
