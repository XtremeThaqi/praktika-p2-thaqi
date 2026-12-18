import { buttonStyles } from '../components/ui/buttonStyles'
import { ApiError } from './api'

/**
 * Shared operational styles. Buttons and fields are composed from the Sofra
 * design tokens rather than maintaining a second visual system.
 */
export const ui = {
  primary: buttonStyles({ variant: 'solid' }),
  secondary: buttonStyles({ variant: 'secondary' }),
  danger: buttonStyles({ variant: 'danger' }),
  dangerSecondary: buttonStyles({ variant: 'dangerSecondary' }),
  input: 'sofra-field mt-1 min-h-11 border-sofra-field-border focus:border-sofra-teal aria-invalid:border-sofra-error aria-invalid:focus:border-sofra-error aria-invalid:focus:outline-sofra-error',
  card: 'rounded-sofra border border-sofra-line bg-sofra-paper p-5 sm:p-6',
  dialog: 'm-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-sofra border border-sofra-line bg-sofra-paper p-0 text-sofra-ink shadow-2xl backdrop:bg-sofra-teal-deep/60',
  dialogTitle: 'font-display text-2xl leading-tight text-sofra-teal',
  dialogDescription: 'mt-2 text-sm leading-6 text-sofra-muted',
  dialogError: 'border border-sofra-error/25 bg-sofra-error-soft p-3 text-sm leading-6 text-sofra-error',
}

export function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError && Object.keys(cause.fields).length) return Object.values(cause.fields).flat().join(' ')
  return cause instanceof Error ? cause.message : 'The change could not be saved.'
}
