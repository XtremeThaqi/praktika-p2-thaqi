/** Integer cents in, exact euro display out. No floating-point arithmetic is used. */
export function euro(cents: number): string {
  const absolute = Math.abs(Math.trunc(cents))
  const whole = Math.floor(absolute / 100).toLocaleString('en-US')
  return `${cents < 0 ? '-' : ''}€${whole}.${String(absolute % 100).padStart(2, '0')}`
}

/** Parse a decimal euro amount exactly into integer cents. */
export function cents(input: string, signed = false): number {
  const normalized = input.trim()
  const pattern = signed ? /^-?\d{1,7}(?:\.\d{1,2})?$/ : /^\d{1,7}(?:\.\d{1,2})?$/
  if (!pattern.test(normalized)) throw new Error('Enter euros with at most two decimal places.')

  const negative = normalized.startsWith('-')
  const [whole, fraction = ''] = (negative ? normalized.slice(1) : normalized).split('.')
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (value > 1_000_000) throw new Error('Price exceeds the €10,000 limit.')
  return negative && value !== 0 ? -value : value
}
