import { UNDO_WINDOW_MS, type DeferredAction } from '../lib/deferred-actions'

type Props = {
  pending: DeferredAction[]
  onUndo: (id: number) => void
  /** A delayed step that failed: shown here, where the person's eyes are, until dismissed. */
  error?: string
  onDismissError?: () => void
}

/**
 * The bottom-of-screen stack of steps waiting for their undo window, newest
 * last. Each one shows a shrinking bar and an Undo button; once sending
 * starts it says "Saving…" and can no longer be undone.
 */
export function UndoToast({ pending, onUndo, error, onDismissError }: Props) {
  const visible = pending.slice(-3)
  const hidden = pending.length - visible.length
  return <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-end sm:px-6 sm:pb-6">
    {error && <div role="alert" className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-sofra border border-sofra-error/40 bg-sofra-error-soft px-4 py-3 text-sm leading-6 text-sofra-error shadow-lg">
      <p className="min-w-0 flex-1">{error}</p>
      {onDismissError && <button type="button" className="-my-1 inline-flex min-h-11 shrink-0 items-center px-2 font-semibold underline underline-offset-4" onClick={onDismissError}>Dismiss</button>}
    </div>}
    <div role="status" aria-live="polite" className="flex w-full max-w-md flex-col gap-2">
      {hidden > 0 && <p className="pointer-events-auto self-end rounded-sofra-sm bg-sofra-teal-deep/90 px-2.5 py-1 text-xs font-semibold text-white">+{hidden} more waiting</p>}
      {visible.map((action) => <div key={action.id} className="pointer-events-auto relative overflow-hidden rounded-sofra bg-sofra-teal-deep text-white shadow-lg">
        <div className="flex min-h-14 items-center gap-3 py-1.5 pl-4 pr-1.5">
          <p className="min-w-0 flex-1 text-sm font-semibold leading-5">{action.label}</p>
          {action.state === 'waiting'
            ? <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-sofra-sm px-4 text-sm font-bold uppercase tracking-wide text-sofra-sand hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={() => onUndo(action.id)}>Undo<span className="sr-only">: {action.label}</span></button>
            : <span className="shrink-0 px-4 text-sm text-white/75">Saving…</span>}
        </div>
        {/* Mounted with the step, so the bar runs once over the whole window and re-renders do not restart it. */}
        {action.state === 'waiting' && <span aria-hidden="true" className="sofra-undo-bar absolute inset-x-0 bottom-0 h-1 origin-left bg-sofra-sand/80" style={{ animationDuration: `${UNDO_WINDOW_MS}ms` }} />}
      </div>)}
    </div>
  </div>
}
