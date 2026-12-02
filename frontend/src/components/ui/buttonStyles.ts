export type ButtonVariant = 'primary' | 'solid' | 'secondary' | 'inverse' | 'outlineInverse' | 'danger' | 'quiet'
export type ButtonSize = 'sm' | 'md' | 'lg'

const base = 'inline-flex items-center justify-center gap-2 rounded-sofra border font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50'

const variants: Record<ButtonVariant, string> = {
  primary: 'border-sofra-burgundy bg-sofra-burgundy text-sofra-ivory hover:border-sofra-burgundy-deep hover:bg-sofra-burgundy-deep',
  solid: 'border-sofra-teal bg-sofra-teal text-sofra-ivory hover:border-sofra-teal-deep hover:bg-sofra-teal-deep',
  secondary: 'border-sofra-teal/45 bg-transparent text-sofra-teal hover:border-sofra-teal hover:bg-sofra-teal hover:text-sofra-ivory',
  inverse: 'border-sofra-ivory bg-sofra-ivory text-sofra-teal hover:border-sofra-ivory-deep hover:bg-sofra-ivory-deep',
  outlineInverse: 'border-sofra-ivory/40 bg-transparent text-sofra-ivory hover:border-sofra-ivory hover:bg-sofra-ivory/10',
  danger: 'border-sofra-error/40 bg-transparent text-sofra-error hover:border-sofra-error hover:bg-sofra-error hover:text-sofra-ivory',
  quiet: 'border-transparent bg-transparent text-sofra-teal underline decoration-1 underline-offset-4 hover:text-sofra-burgundy',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-xs uppercase tracking-[0.14em]',
  md: 'min-h-11 px-5 text-sm',
  lg: 'min-h-12 px-6 text-sm sm:min-h-13 sm:px-7 sm:text-base',
}

export function buttonStyles(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  const { variant = 'primary', size = 'md', className = '' } = options
  return [base, variants[variant], sizes[size], className].filter(Boolean).join(' ')
}
