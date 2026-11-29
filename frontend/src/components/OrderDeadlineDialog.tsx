import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { errorMessage, ui } from '../lib/management-ui'

type Props = {
  title: string
  description: string
  confirmLabel: string
  initialValue: string
  requiresReason: boolean
  onConfirm: (dateTimeLocal: string, reason?: string) => Promise<void>
  onDismiss: () => void
}

export function OrderDeadlineDialog({ title, description, confirmLabel, initialValue, requiresReason, onConfirm, onDismiss }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const dateRef = useRef<HTMLInputElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const submittingRef = useRef(false)
  const titleId = useId()
  const descriptionId = useId()
  const dateId = useId()
  const reasonId = useId()
  const errorId = useId()
  const [dateTime, setDateTime] = useState(initialValue)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState<'date' | 'reason' | 'form'>('form')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog?.showModal()
    dateRef.current?.focus()
    return () => {
      if (dialog?.open) dialog.close()
      queueMicrotask(() => {
        if (document.querySelector('dialog[open]')) return
        if (opener?.isConnected) opener.focus()
        else document.querySelector<HTMLElement>('main h1')?.focus()
      })
    }
  }, [])

  function dismiss() {
    if (!submittingRef.current) onDismiss()
  }

  function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>('input:not(:disabled), textarea:not(:disabled), button:not(:disabled)') ?? [])]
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
    if (!dateTime) {
      setError('Choose an estimated pickup-ready time.')
      setErrorField('date')
      dateRef.current?.focus()
      return
    }
    const parsed = new Date(dateTime)
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      setError('Choose a time in the future.')
      setErrorField('date')
      dateRef.current?.focus()
      return
    }
    const trimmed = reason.trim()
    if (requiresReason && (trimmed.length < 8 || trimmed.length > 500)) {
      setError('Enter a reason between 8 and 500 characters.')
      setErrorField('reason')
      reasonRef.current?.focus()
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError('')
    try {
      await onConfirm(dateTime, requiresReason ? trimmed : undefined)
      onDismiss()
    } catch (cause) {
      setError(errorMessage(cause))
      setErrorField('form')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return <dialog ref={dialogRef} tabIndex={-1} aria-labelledby={titleId} aria-describedby={descriptionId} aria-modal="true" onKeyDown={keepFocusInside} onCancel={(event) => { event.preventDefault(); dismiss() }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-0 text-stone-950 shadow-2xl backdrop:bg-stone-950/55">
    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-5 p-5 sm:p-7">
      <div><h2 id={titleId} className="text-2xl font-bold tracking-tight">{title}</h2><p id={descriptionId} className="mt-2 text-sm leading-6 text-stone-700">{description}</p></div>
      <label htmlFor={dateId} className="block text-sm font-semibold text-stone-800">Estimated pickup-ready time<input ref={dateRef} id={dateId} type="datetime-local" value={dateTime} onChange={(event) => { setDateTime(event.target.value); setError(''); setErrorField('form') }} required aria-invalid={errorField === 'date'} aria-describedby={errorField === 'date' ? errorId : undefined} className={ui.input} disabled={submitting} /></label>
      {requiresReason && <label htmlFor={reasonId} className="block text-sm font-semibold text-stone-800">Reason <span className="font-normal text-stone-600">(8-500 characters)</span><textarea ref={reasonRef} id={reasonId} value={reason} onChange={(event) => { setReason(event.target.value); setError(''); setErrorField('form') }} minLength={8} maxLength={500} rows={3} required aria-invalid={errorField === 'reason'} aria-describedby={errorField === 'reason' ? errorId : undefined} className={ui.input} disabled={submitting} /></label>}
      {error && <p id={errorId} role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {submitting && <p role="status" className="text-sm text-stone-600">Saving change...</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button ref={cancelRef} type="button" onClick={dismiss} disabled={submitting} className={ui.secondary}>Cancel</button><button type="submit" disabled={submitting} className={ui.primary}>{submitting ? 'Saving...' : confirmLabel}</button></div>
    </form>
  </dialog>
}
