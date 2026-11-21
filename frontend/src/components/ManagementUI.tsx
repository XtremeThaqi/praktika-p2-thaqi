import type { ReactNode } from 'react'

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  return <label className="block text-sm font-semibold leading-6 text-stone-800">{label}{children}{hint && <span className="mt-1 block text-xs font-normal leading-5 text-stone-600">{hint}</span>}{error && <span className="mt-1 block text-xs font-normal leading-5 text-red-800">{error}</span>}</label>
}

export function Feedback({ error, success }: { error?: string; success?: string }) {
  return <>{error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">{error}</p>}{success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">{success}</p>}</>
}
