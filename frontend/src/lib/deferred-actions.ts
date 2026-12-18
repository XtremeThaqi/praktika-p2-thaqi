// "Wait, then send": a staff step shows on screen at once, but its request
// only leaves after a short undo window. Undo simply drops the request, so the
// server (and the customer) never hear about it. Pure logic with injectable
// timers, so unit tests can drive it.

export type SendOptions = { keepalive: boolean }

export type DeferredState = 'waiting' | 'sending'

export type DeferredAction<T = unknown> = {
  id: number
  /** Actions with the same key (an order) are sent one after another, in order. */
  key: string
  /**
   * Waiting actions on the same key but another group are sent at once when a
   * new action arrives, because the new step depends on them (an item can only
   * be finished once the order has started). Same-group steps stay undoable.
   */
  group: string
  /** "Order #12 started", shown in the toast. */
  label: string
  /** What to call it in an error: "start order #12". */
  verb: string
  state: DeferredState
  dueAt: number
  /** Optimistic change; the page applies it to its own data while the action is pending. */
  apply: (value: T) => T
  send: (options: SendOptions) => Promise<unknown>
}

export type ScheduleInput<T> = Pick<DeferredAction<T>, 'key' | 'group' | 'label' | 'verb' | 'apply' | 'send'>

type Timers = {
  now: () => number
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

export type DeferredQueueOptions = {
  delayMs?: number
  timers?: Timers
  /** Every change to the pending list (for the toast and the optimistic view). */
  onChange: (pending: DeferredAction[]) => void
  /**
   * Runs once the server answered, before the action leaves the pending list,
   * so the page can reload first and the order never flickers back.
   */
  onSettled: (action: DeferredAction, error: unknown | null) => Promise<void> | void
}

export const UNDO_WINDOW_MS = 5_000

const defaultTimers: Timers = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export function createDeferredQueue({ delayMs = UNDO_WINDOW_MS, timers = defaultTimers, onChange, onSettled }: DeferredQueueOptions) {
  let nextId = 1
  let actions: DeferredAction[] = []
  const handles = new Map<number, unknown>()
  // The tail of each key's chain of sends, so one order's requests never overtake each other.
  const chains = new Map<string, Promise<void>>()
  let disposed = false

  const emit = () => { if (!disposed) onChange([...actions]) }

  function remove(id: number) {
    actions = actions.filter((action) => action.id !== id)
    emit()
  }

  function send(id: number, options: SendOptions = { keepalive: false }): Promise<void> {
    const action = actions.find((entry) => entry.id === id)
    if (!action || action.state !== 'waiting') return chains.get(action?.key ?? '') ?? Promise.resolve()
    const handle = handles.get(id)
    if (handle !== undefined) timers.clearTimeout(handle)
    handles.delete(id)
    action.state = 'sending'
    actions = actions.map((entry) => entry.id === id ? { ...action } : entry)
    emit()

    const previous = chains.get(action.key) ?? Promise.resolve()
    const run = previous.then(async () => {
      let error: unknown | null = null
      try { await action.send(options) } catch (cause) { error = cause ?? new Error('The change could not be saved.') }
      try { await onSettled(action, error) } catch { /* the page reports its own reload problems */ }
      remove(id)
    })
    chains.set(action.key, run)
    void run.finally(() => { if (chains.get(action.key) === run) chains.delete(action.key) })
    return run
  }

  function flushAll(options: SendOptions = { keepalive: false }): Promise<void> {
    return Promise.all(actions.filter((entry) => entry.state === 'waiting').map((entry) => send(entry.id, options))).then(() => undefined)
  }

  return {
    schedule<T>(input: ScheduleInput<T>): number {
      if (disposed) throw new Error('This screen has closed.')
      // A dependent step sends what it depends on now, in order, before itself.
      for (const waiting of actions.filter((entry) => entry.key === input.key && entry.group !== input.group && entry.state === 'waiting')) {
        void send(waiting.id)
      }
      const id = nextId++
      const action: DeferredAction = { ...(input as unknown as ScheduleInput<unknown>), id, state: 'waiting', dueAt: timers.now() + delayMs }
      actions = [...actions, action]
      handles.set(id, timers.setTimeout(() => { void send(id) }, delayMs))
      emit()
      return id
    },

    /** Drops a waiting action. False once it is being sent: by then it cannot be taken back. */
    undo(id: number): boolean {
      const action = actions.find((entry) => entry.id === id)
      if (!action || action.state !== 'waiting') return false
      const handle = handles.get(id)
      if (handle !== undefined) timers.clearTimeout(handle)
      handles.delete(id)
      remove(id)
      return true
    },

    /** Sends every waiting action now, e.g. when the page is closing (keepalive lets it finish). */
    flushAll,

    pending(): DeferredAction[] {
      return [...actions]
    },

    /** Stops reporting to the page; anything still waiting is sent first. */
    dispose(options: SendOptions = { keepalive: true }): Promise<void> {
      const flushed = flushAll(options)
      disposed = true
      return flushed
    },
  }
}

export type DeferredQueue = ReturnType<typeof createDeferredQueue>

/** The page's data with every pending action applied, oldest first. */
export function applyPending<T extends { id: number }>(items: T[], pending: DeferredAction[], keyOf: (item: T) => string = (item) => String(item.id)): T[] {
  if (!pending.length) return items
  return items.map((item) => pending
    .filter((action) => action.key === keyOf(item))
    .reduce((value, action) => (action.apply as (value: T) => T)(value), item))
}

type ApiLikeError = { status?: number; code?: string | null; message?: string }

/**
 * The error a failed delayed step shows. It names the order and the step, says
 * why, and that the screen has put the order back. The live demo's refusals
 * (code demo_restricted) say so plainly.
 */
export function deferredFailureMessage(verb: string, cause: unknown, subject = 'The order'): string {
  const error = (cause ?? {}) as ApiLikeError
  const reason = typeof error.message === 'string' && error.message.trim() ? error.message.trim() : 'The change could not be saved.'
  const back = `${subject} is back to how it was.`
  if (error.code === 'demo_restricted') return `The live demo did not allow this: couldn’t ${verb}. ${reason} ${back}`
  if (error.status === 0) return `Couldn’t ${verb}: the server could not be reached. ${back} Try again when the connection is back.`
  if (error.status === 409) return `Couldn’t ${verb}: ${reason} ${back} The list now shows the latest state.`
  return `Couldn’t ${verb}: ${reason} ${back}`
}
