import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ApiError } from '../lib/api'
import { safeAfterAuthPath } from '../lib/auth-redirect'
import { buttonStyles } from '../components/ui/buttonStyles'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, loading, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string[]>>({})
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  // Where to go once signed in: back to the page that sent the customer here (the cart), if it is a safe in-app path.
  const destination = safeAfterAuthPath((location.state as { from?: unknown } | null)?.from)

  if (loading) return <main className="sofra-container flex-1 py-20" role="status">Checking your session…</main>
  // Also reached right after a successful submit, when the user is set; so it must use the same destination.
  if (user) return <Navigate to={destination} replace />

  function focusFirstProblem(problemFields: Record<string, string[]>) {
    const first = (['name', 'email', 'password', 'confirmation'] as const).find((key) => problemFields[key])
    if (first) document.getElementById(`auth-${first}`)?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current) return
    setError('')
    setFields({})
    if (mode === 'register' && password !== confirmation) {
      setError('Passwords do not match.')
      document.getElementById('auth-confirmation')?.focus()
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    try {
      if (mode === 'login') await signIn(email, password)
      else await signUp(name, email, password, confirmation)
      navigate(destination, { replace: true })
    } catch (cause) {
      if (cause instanceof ApiError) {
        setError(cause.status === 419 ? 'Your session expired. Please try again.' : cause.message)
        setFields(cause.fields)
        focusFirstProblem(cause.fields)
      } else setError('Something went wrong. Please try again.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const registerMode = mode === 'register'
  return <main className="flex-1 bg-sofra-ivory px-5 py-12 sm:py-20">
    <section className="mx-auto w-full max-w-md rounded-sofra border border-sofra-line bg-sofra-paper p-7 sm:p-10">
      <p className="sofra-eyebrow text-sofra-burgundy">Sofra account</p>
      <h1 className="mt-2 font-display text-4xl leading-tight text-sofra-teal">{registerMode ? 'Create your account' : 'Welcome back'}</h1>
      <p className="mt-3 text-sofra-muted">{registerMode ? 'Join Sofra to prepare for restaurant pickup ordering.' : 'Sign in to your Sofra account.'}</p>
      <p className="mt-2 text-xs text-sofra-muted">All fields are required.</p>
      <form onSubmit={submit} aria-busy={submitting} className="mt-6 space-y-5">
        {registerMode && <label htmlFor="auth-name" className="block text-sm font-semibold">Name<input id="auth-name" autoComplete="name" required minLength={2} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(fields.name)} aria-describedby={fields.name ? 'auth-name-error' : undefined} className="sofra-field mt-2" />{fields.name && <span id="auth-name-error" className="mt-1 block text-sofra-error">Error: {fields.name[0]}</span>}</label>}
        <label htmlFor="auth-email" className="block text-sm font-semibold">Email<input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(fields.email)} aria-describedby={fields.email ? 'auth-email-error' : undefined} className="sofra-field mt-2" />{fields.email && <span id="auth-email-error" className="mt-1 block text-sofra-error">Error: {fields.email[0]}</span>}</label>
        <label htmlFor="auth-password" className="block text-sm font-semibold">Password<input id="auth-password" type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} required minLength={registerMode ? 12 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} aria-invalid={Boolean(fields.password)} aria-describedby={[registerMode ? 'auth-password-hint' : null, fields.password ? 'auth-password-error' : null].filter(Boolean).join(' ') || undefined} className="sofra-field mt-2" />{registerMode && <span id="auth-password-hint" className="mt-1 block text-xs font-normal text-sofra-muted">Use at least 12 characters.</span>}{fields.password && <span id="auth-password-error" className="mt-1 block text-sofra-error">Error: {fields.password[0]}</span>}</label>
        {registerMode && <label htmlFor="auth-confirmation" className="block text-sm font-semibold">Confirm password<input id="auth-confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} aria-invalid={error === 'Passwords do not match.'} aria-describedby={error === 'Passwords do not match.' ? 'auth-form-error' : undefined} className="sofra-field mt-2" /></label>}
        {error && <p id="auth-form-error" role="alert" className="rounded-sofra bg-sofra-error/10 p-3 text-sm text-sofra-error">{error}</p>}
        {submitting && <p role="status" className="sr-only">Submitting your request…</p>}
        <button disabled={submitting} type="submit" className={buttonStyles({ variant: 'primary', className: 'w-full' })}>{submitting ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'}</button>
      </form>
      <p className="mt-7 text-center text-sm text-sofra-muted">{registerMode ? 'Already have an account?' : 'New to Sofra?'} <Link className="font-semibold text-sofra-burgundy underline underline-offset-4" to={registerMode ? '/login' : '/register'}>{registerMode ? 'Sign in' : 'Create an account'}</Link></p>
    </section>
  </main>
}
