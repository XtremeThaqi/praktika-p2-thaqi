import { useCallback, useEffect, useRef, useState } from 'react'
import { createDeferredQueue, type DeferredAction, type DeferredQueue, type ScheduleInput } from './deferred-actions'

type Settled = (action: DeferredAction, error: unknown | null) => Promise<void> | void

/**
 * The page's undo queue. Leaving the page (closing the tab, or going to
 * another screen) sends whatever is still waiting, with keepalive.
 */
export function useDeferredActions(onSettled: Settled) {
  const [pending, setPending] = useState<DeferredAction[]>([])
  const settled = useRef(onSettled)
  const queue = useRef<DeferredQueue | null>(null)

  useEffect(() => {
    settled.current = onSettled
  }, [onSettled])

  useEffect(() => {
    const created = createDeferredQueue({
      onChange: setPending,
      onSettled: (action, error) => settled.current(action, error),
    })
    queue.current = created
    const leave = () => { void created.flushAll({ keepalive: true }) }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      void created.dispose({ keepalive: true })
      if (queue.current === created) queue.current = null
    }
  }, [])

  const schedule = useCallback(<T,>(input: ScheduleInput<T>): number | null => queue.current?.schedule(input) ?? null, [])
  const undo = useCallback((id: number): boolean => queue.current?.undo(id) ?? false, [])

  return { pending, schedule, undo }
}
