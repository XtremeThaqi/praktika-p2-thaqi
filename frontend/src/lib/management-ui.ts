import { ApiError } from './api'

export const ui = {
  primary: 'inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-700 px-4 py-2.5 font-semibold text-white shadow-sm transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50',
  secondary: 'inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 font-semibold text-stone-800 shadow-sm transition hover:border-orange-300 hover:bg-orange-50/60 hover:text-orange-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50',
  danger: 'inline-flex min-h-11 items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2.5 font-semibold text-red-800 shadow-sm transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50',
  input: 'mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-stone-950 shadow-sm transition placeholder:text-stone-400 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-200 disabled:bg-stone-100',
  card: 'rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_12px_30px_-24px_rgba(41,37,36,0.45)] sm:p-6',
}

export function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError && Object.keys(cause.fields).length) return Object.values(cause.fields).flat().join(' ')
  return cause instanceof Error ? cause.message : 'The change could not be saved.'
}
