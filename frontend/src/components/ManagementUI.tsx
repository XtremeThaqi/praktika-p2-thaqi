import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'

type FieldProps = {
  label: string
  children: ReactNode
  hint?: string
  error?: string
}

type ControlProps = {
  required?: boolean
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

export function Field({ label, children, hint, error }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const control = isValidElement(children) ? children as ReactElement<ControlProps> : null
  const required = Boolean(control?.props.required)
  const existingDescription = control?.props['aria-describedby']
  const describedBy = [existingDescription, hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  const linked = control
    ? cloneElement(control, {
        'aria-invalid': error ? true : control.props['aria-invalid'],
        'aria-describedby': describedBy,
      })
    : children

  return <label className="block text-sm font-semibold leading-6 text-stone-800">
    {label}
    {required && <><span aria-hidden="true" className="text-red-700"> *</span><span className="sr-only"> (required)</span></>}
    {linked}
    {hint && <span id={hintId} className="mt-1 block text-xs font-normal leading-5 text-stone-600">{hint}</span>}
    {error && <span id={errorId} className="mt-1 block text-xs font-normal leading-5 text-red-800">Error: {error}</span>}
  </label>
}

export function Feedback({ error, success }: { error?: string; success?: string }) {
  return <>{error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">{error}</p>}{success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">{success}</p>}</>
}
