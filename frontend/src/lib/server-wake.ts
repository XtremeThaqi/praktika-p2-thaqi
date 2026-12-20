/** An awake server answers well within this, so a longer wait means it is starting up. */
export const WAKE_NOTICE_AFTER_MS = 4_000

type Timers = { set: (run: () => void, ms: number) => unknown; clear: (timer: never) => void }

const browserTimers: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer) }

// The free demo server sleeps when nobody uses it, so the first request waits for it to start.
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
