export type AuthMode = 'login' | 'register'
export type AuthField = 'name' | 'email' | 'password' | 'confirmation'
export type AuthValues = Record<AuthField, string>
export type AuthFieldErrors = Partial<Record<AuthField, string>>
export type AuthFailure = { status: number; message: string; fields: Record<string, string[]>; code?: string | null }
export type AuthFailureCopy = { message: string | null; fields: AuthFieldErrors; emailTaken: boolean }

export const AUTH_FIELD_ORDER: AuthField[] = ['name', 'email', 'password', 'confirmation']
export const MIN_PASSWORD_LENGTH = 12

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Checks done before anything is sent, with one plain sentence per field. */
export function validateAuthForm(mode: AuthMode, values: AuthValues): AuthFieldErrors {
  const errors: AuthFieldErrors = {}
  if (mode === 'register') {
    const name = values.name.trim()
    if (name.length < 2) errors.name = 'Enter your name, at least 2 characters.'
    else if (name.length > 160) errors.name = 'Use a name of up to 160 characters.'
  }
  const email = values.email.trim()
  if (!email) errors.email = 'Enter your email address.'
  else if (!EMAIL_SHAPE.test(email)) errors.email = 'Enter an email address like name@example.com.'
  if (!values.password) errors.password = mode === 'login' ? 'Enter your password.' : `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`
  else if (mode === 'register' && values.password.length < MIN_PASSWORD_LENGTH) errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  if (mode === 'register') {
    if (!values.confirmation) errors.confirmation = 'Type your password again.'
    else if (values.confirmation !== values.password) errors.confirmation = 'The passwords don’t match.'
  }
  return errors
}

/**
 * Customer wording for a failed sign-in or registration. Known server answers
 * get clearer copy; any other server field message is shown as it is.
 */
export function authFailureCopy(mode: AuthMode, failure: AuthFailure): AuthFailureCopy {
  if (failure.status === 0) return { message: 'We couldn’t reach Sofra. Check your connection and try again.', fields: {}, emailTaken: false }
  if (failure.code === 'account_suspended') return { message: 'This account is suspended. Contact Sofra if you think this is a mistake.', fields: {}, emailTaken: false }
  if (failure.status === 401 && mode === 'login') return { message: 'That email and password don’t match. Check both and try again.', fields: {}, emailTaken: false }
  if (failure.status === 419) return { message: 'Your session expired. Please try again.', fields: {}, emailTaken: false }
  if (failure.status === 429) return { message: 'Too many attempts. Wait a minute, then try again.', fields: {}, emailTaken: false }
  if (failure.status >= 500) return { message: 'Something went wrong on our side. Please try again in a moment.', fields: {}, emailTaken: false }

  const fields: AuthFieldErrors = {}
  let emailTaken = false
  let message: string | null = null
  for (const [key, messages] of Object.entries(failure.fields)) {
    const first = messages[0]
    if (!first) continue
    if (key === 'email' && /already been taken/i.test(first)) {
      fields.email = 'An account with this email already exists.'
      emailTaken = true
    } else if (key === 'password' && /confirmation does not match/i.test(first)) {
      fields.confirmation = 'The passwords don’t match.'
    } else if (key === 'password_confirmation') {
      fields.confirmation = first
    } else if ((AUTH_FIELD_ORDER as string[]).includes(key)) {
      fields[key as AuthField] = first
    } else {
      message = first
    }
  }
  if (!message && Object.keys(fields).length === 0) message = failure.message || 'Something went wrong. Please try again.'
  return { message, fields, emailTaken }
}

/** The first field with a problem, in the order the form shows them. */
export function firstAuthProblem(fields: AuthFieldErrors): AuthField | null {
  return AUTH_FIELD_ORDER.find((field) => fields[field]) ?? null
}
