import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { actionReason } from '../lib/action-reason'
import { errorMessage, ui } from '../lib/management-ui'

type Props = {
  title: string
  description: string
  confirmLabel: string
  requiresReason: boolean
  destructive?: boolean
  /** The button that closes without a change: "Back", or "Keep order" when the change would end an order. */
  dismissLabel?: string
  /** One-tap reasons shown above the text box. Picking one makes the typed details optional. */
  quickReasons?: readonly string[]
  onConfirm: (reason?: string) => Promise<void>
  onDismiss: () => void
}

export function ManagementActionDialog({ title, description, confirmLabel, requiresReason, destructive = false, dismissLabel = 'Back', quickReasons = [], onConfirm, onDismiss }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const submittingRef = useRef(false)
  const titleId = useId()
  const descriptionId = useId()
  const reasonId = useId()
  const errorId = useId()
  const [reason, setReason] = useState('')
  const [quick, setQuick] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const offersQuick = requiresReason && quickReasons.length > 0

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog?.showModal()
    // With quick reasons, focus stays off the text box so the keyboard doesn't cover them on a phone.
    if (requiresReason && !offersQuick) reasonRef.current?.focus()
    else if (offersQuick) dialogRef.current?.querySelector<HTMLElement>('[data-quick-reason]')?.focus()
    else cancelRef.current?.focus()

    return () => {
      if (dialog?.open) dialog.close()
      queueMicrotask(() => {
        if (document.querySelector('dialog[open]')) return
        if (opener?.isConnected) opener.focus()
        else document.querySelector<HTMLElement>('main h1')?.focus()
      })
    }
  }, [requiresReason, offersQuick])

  useEffect(() => {
    if (submitting) dialogRef.current?.focus()
  }, [submitting])

  function dismiss() {
    if (!submittingRef.current) onDismiss()
  }

  function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>('textarea:not(:disabled), button:not(:disabled)') ?? [])]
    if (!controls.length) {
      event.preventDefault()
      dialogRef.current?.focus()
      return
    }
    const first = controls[0]
    const last = controls[controls.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || !dialogRef.current?.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !dialogRef.current?.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current) return
    const checked = actionReason(quick, reason, offersQuick)
    if (requiresReason && 'error' in checked) {
      setError(checked.error)
      reasonRef.current?.focus()
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError('')
    try {
      await onConfirm(requiresReason && 'reason' in checked ? checked.reason : undefined)
      onDismiss()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return <dialog ref={dialogRef} tabIndex={-1} aria-labelledby={titleId} aria-describedby={descriptionId} aria-modal="true" onKeyDown={keepFocusInside} onCancel={(event) => { event.preventDefault(); dismiss() }} className={ui.dialog}>
    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-5 p-5 sm:p-7">
      <div><h2 id={titleId} className={ui.dialogTitle}>{title}</h2><p id={descriptionId} className={ui.dialogDescription}>{description}</p></div>
      {offersQuick && <div role="group" aria-label="Reason" className="flex flex-wrap gap-2">
        {quickReasons.map((label) => {
          const active = quick === label
          return <button key={label} type="button" data-quick-reason aria-pressed={active} disabled={submitting} onClick={() => { setQuick(active ? null : label); setError('') }}
            className={`min-h-11 rounded-sofra border px-3.5 text-sm font-semibold transition-colors duration-200 disabled:opacity-50 ${active ? 'border-sofra-teal bg-sofra-teal text-sofra-on-teal' : 'border-sofra-line-strong bg-sofra-paper text-sofra-teal hover:border-sofra-teal'}`}>{label}</button>
        })}
      </div>}
      {requiresReason && <label htmlFor={reasonId} className="block text-sm font-semibold text-sofra-ink">{offersQuick ? <>Details <span className="font-normal text-sofra-muted">{quick ? '(optional)' : '(or write your own reason)'}</span></> : 'Reason'}<textarea ref={reasonRef} id={reasonId} value={reason} onChange={(event) => { setReason(event.target.value); setError('') }} maxLength={500} rows={offersQuick ? 2 : 4} required={!quick} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className={ui.input} disabled={submitting} /></label>}
      {error && <p id={errorId} role="alert" className={ui.dialogError}>{error}</p>}
      {submitting && <p role="status" className="text-sm text-sofra-muted">Saving change…</p>}
      <div className="flex flex-col-reverse gap-2 border-t border-sofra-line pt-5 sm:flex-row sm:justify-end"><button ref={cancelRef} type="button" onClick={dismiss} disabled={submitting} className={ui.secondary}>{dismissLabel}</button><button type="submit" disabled={submitting} className={destructive ? ui.danger : ui.primary}>{submitting ? 'Saving…' : confirmLabel}</button></div>
    </form>
  </dialog>
}
