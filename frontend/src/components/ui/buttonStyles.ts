export type ButtonVariant = 'primary' | 'solid' | 'secondary' | 'inverse' | 'outlineInverse' | 'danger' | 'dangerSecondary' | 'text'
export type ButtonSize = 'sm' | 'md' | 'lg'

const base = 'inline-flex items-center justify-center gap-2 rounded-sofra border font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50'

const variants: Record<ButtonVariant, string> = {
  primary: 'border-sofra-paprika bg-sofra-paprika text-sofra-on-paprika hover:border-sofra-paprika-deep hover:bg-sofra-paprika-deep',
  solid: 'border-sofra-teal bg-sofra-teal text-sofra-on-teal hover:border-sofra-teal-deep hover:bg-sofra-teal-deep',
  secondary: 'border-sofra-line-strong bg-transparent text-sofra-teal hover:border-sofra-teal hover:bg-sofra-teal hover:text-sofra-on-teal',
  inverse: 'border-sofra-on-teal bg-sofra-on-teal text-sofra-teal hover:border-sofra-ivory-deep hover:bg-sofra-ivory-deep',
  outlineInverse: 'border-sofra-on-teal/50 bg-transparent text-sofra-on-teal hover:border-sofra-on-teal hover:bg-sofra-on-teal/10',
  danger: 'border-sofra-error bg-sofra-error text-white hover:border-sofra-error-deep hover:bg-sofra-error-deep',
  dangerSecondary: 'border-sofra-error/60 bg-transparent text-sofra-error hover:border-sofra-error hover:bg-sofra-error-soft',
  text: 'border-transparent bg-transparent text-sofra-teal underline decoration-1 underline-offset-4 hover:text-sofra-paprika-text',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3.5 text-sm',
  md: 'min-h-11 px-5 text-sm',
  lg: 'min-h-12 px-6 text-sm sm:min-h-13 sm:px-7 sm:text-base',
}

export function buttonStyles(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  const { variant = 'primary', size = 'md', className = '' } = options
  return [base, variants[variant], sizes[size], className].filter(Boolean).join(' ')
}
