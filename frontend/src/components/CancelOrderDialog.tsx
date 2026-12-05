import { useEffect, useId, useRef } from 'react'
import { buttonStyles } from './ui/buttonStyles'

/**
 * Confirm before cancelling. "Keep my order" has focus, so Enter or Escape
 * never cancels by accident.
 */
export function CancelOrderDialog({ restaurant, busy, error, onConfirm, onDismiss }: {
  restaurant: string
  busy: boolean
  error: string
  onConfirm: () => void
  onDismiss: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const textId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    keepRef.current?.focus()
    return () => { if (dialog?.open) dialog.close() }
  }, [])

  return <dialog
    ref={dialogRef}
    aria-labelledby={titleId}
    aria-describedby={textId}
    onCancel={(event) => { event.preventDefault(); if (!busy) onDismiss() }}
    className="m-auto w-[calc(100%-2rem)] max-w-md rounded-sofra-lg border border-sofra-line bg-sofra-field p-6 text-sofra-ink shadow-sofra-lg backdrop:bg-sofra-teal-deep/50"
  >
    <h2 id={titleId} className="font-display text-2xl leading-tight text-sofra-teal">Cancel this order?</h2>
    <p id={textId} className="mt-3 leading-7 text-sofra-ink">{restaurant} won’t prepare it, and you won’t be charged. You can’t undo this.</p>
    {error && <p role="alert" className="mt-4 rounded-sofra bg-sofra-error-soft p-3 text-sm leading-6 text-sofra-error">{error}</p>}
    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button ref={keepRef} type="button" disabled={busy} onClick={onDismiss} className={buttonStyles({ variant: 'secondary' })}>Keep my order</button>
      <button type="button" disabled={busy} onClick={onConfirm} className={buttonStyles({ variant: 'danger' })}>{busy ? 'Cancelling...' : 'Cancel order'}</button>
    </div>
  </dialog>
}
