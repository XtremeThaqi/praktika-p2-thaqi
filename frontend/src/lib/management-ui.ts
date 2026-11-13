import { ApiError } from './api'

export const ui = {
  primary: 'rounded-xl bg-orange-700 px-4 py-2.5 font-semibold text-white hover:bg-orange-800 disabled:cursor-wait disabled:opacity-50',
  secondary: 'rounded-xl border border-stone-300 bg-white px-4 py-2.5 font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50',
  danger: 'rounded-xl border border-red-300 bg-white px-4 py-2.5 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50',
  input: 'mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-stone-950 shadow-sm focus:border-orange-600 focus:outline-none',
  card: 'rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6',
}

export function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError && Object.keys(cause.fields).length) return Object.values(cause.fields).flat().join(' ')
  return cause instanceof Error ? cause.message : 'The change could not be saved.'
}
