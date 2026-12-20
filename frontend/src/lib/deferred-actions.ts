// A staff step shows on screen at once, but its request only leaves after the
// undo window. Undo drops the request, so the server and the customer never see it.

type SendOptions = { keepalive: boolean }

export type DeferredAction<T = unknown> = {
  id: number
  /** The order. Actions with the same key are sent one after another. */
  key: string
  /**
   * A new action sends the waiting ones of its key with another group straight
   * away, because it depends on them (an item can only be finished once the
   * order has started). Same-group steps stay undoable.
   */
  group: string
  label: string
  verb: string
  state: 'waiting' | 'sending'
  dueAt: number
  apply: (value: T) => T
  send: (options: SendOptions) => Promise<unknown>
}

export type ScheduleInput<T> = Pick<DeferredAction<T>, 'key' | 'group' | 'label' | 'verb' | 'apply' | 'send'>

type Timers = {
  now: () => number
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

export const UNDO_WINDOW_MS = 5_000

const browserTimers: Timers = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export function createDeferredQueue({ delayMs = UNDO_WINDOW_MS, timers = browserTimers, onChange, onSettled }: {
  delayMs?: number
  timers?: Timers
  onChange: (pending: DeferredAction[]) => void
  // Called before the action leaves the list, so the page reloads first and the order never flickers back.
  onSettled: (action: DeferredAction, error: unknown) => Promise<void> | void
}) {
  let nextId = 1
  let actions: DeferredAction[] = []
  const handles = new Map<number, unknown>()
  // The last send of each key, so one order's requests never overtake each other.
  const chains = new Map<string, Promise<void>>()
  let disposed = false

  const emit = () => { if (!disposed) onChange([...actions]) }

  function stopTimer(id: number) {
    timers.clearTimeout(handles.get(id))
    handles.delete(id)
  }

  function remove(id: number) {
    actions = actions.filter((action) => action.id !== id)
    emit()
  }

  function send(id: number, options = { keepalive: false }): Promise<void> {
    const action = actions.find((entry) => entry.id === id)
    if (!action || action.state !== 'waiting') return chains.get(action?.key ?? '') ?? Promise.resolve()
    stopTimer(id)
    action.state = 'sending'
    actions = actions.map((entry) => entry.id === id ? { ...action } : entry)
    emit()

    const run = (chains.get(action.key) ?? Promise.resolve()).then(async () => {
      let error: unknown = null
      try { await action.send(options) } catch (cause) { error = cause }
      try { await onSettled(action, error) } catch { /* the page reports its own reload problems */ }
      remove(id)
    })
    chains.set(action.key, run)
    void run.finally(() => { if (chains.get(action.key) === run) chains.delete(action.key) })
    return run
  }

  function flushAll(options = { keepalive: false }): Promise<void> {
    return Promise.all(actions.filter((entry) => entry.state === 'waiting').map((entry) => send(entry.id, options))).then(() => undefined)
  }

  return {
    schedule<T>(input: ScheduleInput<T>): number {
      for (const waiting of actions.filter((entry) => entry.key === input.key && entry.group !== input.group && entry.state === 'waiting')) {
        void send(waiting.id)
      }
      const id = nextId++
      actions = [...actions, { ...(input as unknown as ScheduleInput<unknown>), id, state: 'waiting', dueAt: timers.now() + delayMs }]
      handles.set(id, timers.setTimeout(() => { void send(id) }, delayMs))
      emit()
      return id
    },

    /** False once the action is being sent: then it can't be taken back. */
    undo(id: number): boolean {
      const action = actions.find((entry) => entry.id === id)
      if (!action || action.state !== 'waiting') return false
      stopTimer(id)
      remove(id)
      return true
    },

    flushAll,

    pending: () => [...actions],

    // Whatever is still waiting is sent first; keepalive lets it finish while the page closes.
    dispose(options = { keepalive: true }): Promise<void> {
      const flushed = flushAll(options)
      disposed = true
      return flushed
    },
  }
}

export type DeferredQueue = ReturnType<typeof createDeferredQueue>

export function applyPending<T extends { id: number }>(items: T[], pending: DeferredAction[], keyOf: (item: T) => string = (item) => String(item.id)): T[] {
  if (!pending.length) return items
  return items.map((item) => pending
    .filter((action) => action.key === keyOf(item))
    .reduce((value, action) => (action.apply as (value: T) => T)(value), item))
}

type ApiLikeError = { status?: number; code?: string | null; message?: string }

export function deferredFailureMessage(verb: string, cause: unknown, subject = 'The order'): string {
  const error = (cause ?? {}) as ApiLikeError
  const reason = error.message?.trim() || 'The change could not be saved.'
  const back = `${subject} is back to how it was.`
  if (error.code === 'demo_restricted') return `The live demo did not allow this: couldn’t ${verb}. ${reason} ${back}`
  if (error.status === 0) return `Couldn’t ${verb}: the server could not be reached. ${back} Try again when the connection is back.`
  if (error.status === 409) return `Couldn’t ${verb}: ${reason} ${back} The list now shows the latest state.`
  return `Couldn’t ${verb}: ${reason} ${back}`
}
