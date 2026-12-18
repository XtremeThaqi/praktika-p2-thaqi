import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useCart } from '../cart/context'
import { ApiError } from '../lib/api'
import { safeAfterAuthPath } from '../lib/auth-redirect'
import { authFailureCopy, firstAuthProblem, MIN_PASSWORD_LENGTH, validateAuthForm, type AuthField, type AuthFieldErrors } from '../lib/auth-form'
import { buttonStyles } from '../components/ui/buttonStyles'
import { DemoSignIn } from '../components/DemoSignIn'
import { demoStartPath, isDemoSite, type DemoRole } from '../lib/demo'

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function AlertIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" {...stroke} strokeWidth={1.5}><circle cx="8" cy="8" r="6.25" /><path d="M8 4.75v3.75M8 11h.01" /></svg>
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return <div>
    <label htmlFor={id} className="block text-sm font-semibold text-sofra-ink">{label}</label>
    <div className="mt-2">{children}</div>
    {error && <p id={`${id}-error`} className="mt-2 flex gap-1.5 text-sm text-sofra-error"><AlertIcon /><span>{error}</span></p>}
    {hint && !error && <p id={`${id}-hint`} className="mt-2 text-xs leading-5 text-sofra-muted">{hint}</p>}
  </div>
}

const fieldClass = (invalid: boolean) => `sofra-field ${invalid ? 'border-sofra-error ring-1 ring-sofra-error' : ''}`

function Benefit({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <li className="flex gap-3">
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sofra-saffron text-sofra-teal-deep">{icon}</span>
    <div><p className="font-semibold text-sofra-on-teal">{title}</p><p className="mt-0.5 text-sm leading-6 text-sofra-on-teal-muted">{children}</p></div>
  </li>
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, signIn, signUp, signInToDemo } = useAuth()
  const cart = useCart()
  const navigate = useNavigate()
  const location = useLocation()
  const [values, setValues] = useState({ name: '', email: '', password: '', confirmation: '' })
  const [fields, setFields] = useState<AuthFieldErrors>({})
  const [error, setError] = useState('')
  const [emailTaken, setEmailTaken] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [demoRole, setDemoRole] = useState<DemoRole | null>(null)
  const [demoError, setDemoError] = useState('')
  const submittingRef = useRef(false)
  const summaryRef = useRef<HTMLDivElement>(null)
  // Where to go once signed in: back to the page that sent the customer here (the cart), if it is a safe in-app path.
  const destination = safeAfterAuthPath((location.state as { from?: unknown } | null)?.from)
  const registerMode = mode === 'register'
  const cartBranch = cart.cart.branch
  const backToCheckout = destination === '/cart'

  useEffect(() => {
    document.title = registerMode ? 'Create an account | Sofra' : 'Sign in | Sofra'
    return () => { document.title = 'Sofra' }
  }, [registerMode])

  // The form shows while the session check runs; a signed-in user is sent on as soon as it is known.
  // Also reached right after a successful submit, when the user is set; so it must use the same destination.
  if (user) return <Navigate to={demoRole ? demoStartPath(demoRole, user, destination) : destination} replace />

  function update(field: AuthField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    if (fields[field]) setFields((current) => ({ ...current, [field]: undefined }))
    if (field === 'email') setEmailTaken(false)
  }

  function showProblems(problems: AuthFieldErrors, message: string) {
    setFields(problems)
    setError(message)
    const first = firstAuthProblem(problems)
    // The summary is announced; focus goes to the first field with a problem so it can be fixed straight away.
    window.requestAnimationFrame(() => { if (first) document.getElementById(`auth-${first}`)?.focus(); else summaryRef.current?.focus() })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current) return
    setEmailTaken(false)
    const problems = validateAuthForm(mode, values)
    if (firstAuthProblem(problems)) { showProblems(problems, 'Check the highlighted fields.'); return }
    setFields({})
    setError('')
    submittingRef.current = true
    setSubmitting(true)
    try {
      if (mode === 'login') await signIn(values.email.trim(), values.password)
      else await signUp(values.name.trim(), values.email.trim(), values.password, values.confirmation)
      navigate(destination, { replace: true })
    } catch (cause) {
      const failure = cause instanceof ApiError ? { status: cause.status, message: cause.message, fields: cause.fields, code: cause.code } : { status: 0, message: '', fields: {} }
      const copy = authFailureCopy(mode, failure)
      setEmailTaken(copy.emailTaken)
      showProblems(copy.fields, copy.message ?? 'Check the highlighted fields.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  async function chooseDemoRole(role: DemoRole) {
    if (submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setDemoError('')
    setDemoRole(role)
    try {
      await signInToDemo(role)
    } catch (cause) {
      setDemoRole(null)
      setDemoError(cause instanceof ApiError && cause.status > 0 ? cause.message : 'We couldn’t reach the demo server. Try again in a moment.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const describedBy = (field: AuthField, hint = false) => [fields[field] ? `auth-${field}-error` : null, hint && !fields[field] ? `auth-${field}-hint` : null].filter(Boolean).join(' ') || undefined
  const passwordType = showPassword ? 'text' : 'password'
  // Switching between sign-in and registration keeps the way back to the cart.
  const otherLink = { to: registerMode ? '/login' : '/register', state: location.state }

  return <main className="flex-1 py-8 sm:py-14">
    <div className="sofra-container grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:gap-14">
      <section aria-labelledby="auth-heading" className="mx-auto w-full max-w-md lg:col-start-2 lg:row-start-1 lg:max-w-none">
        <h1 id="auth-heading" className="font-display text-4xl leading-tight text-sofra-teal sm:text-5xl">{registerMode ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-3 leading-7 text-sofra-muted">{registerMode ? 'It takes a minute. You need an account to place a pickup order.' : 'Sign in to place your order and follow it until it’s ready.'}</p>

        {cart.count > 0 && cartBranch && <div className="mt-5 flex gap-3 rounded-sofra border border-sofra-teal/20 bg-sofra-teal-soft p-4 text-sm leading-6 text-sofra-ink">
          <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-sofra-teal" {...stroke}><path d="M3 4h2l1.6 8.2a1 1 0 0 0 1 .8h6.9a1 1 0 0 0 1-.8L17 7H6" /><circle cx="8.5" cy="16" r="1" /><circle cx="14" cy="16" r="1" /></svg>
          <p><span className="font-semibold">Your cart is kept.</span> {cart.count} {cart.count === 1 ? 'item' : 'items'} from {cartBranch.restaurantName}.{backToCheckout ? ' You’ll go straight back to checkout.' : ''}</p>
        </div>}

        {demoSite && !registerMode && <DemoSignIn pending={demoRole} disabled={submitting} error={demoError} onChoose={(role) => void chooseDemoRole(role)} />}
        {demoSite && registerMode && <p className="mt-5 rounded-sofra border border-sofra-teal/20 bg-sofra-teal-soft p-4 text-sm leading-6 text-sofra-ink"><span className="font-semibold">This is a public demo.</span> Please don’t use your real name, email or password. Accounts are deleted every night.</p>}

        <form onSubmit={submit} noValidate aria-busy={submitting} className="mt-6 space-y-5 rounded-sofra-lg border border-sofra-line bg-sofra-field p-5 shadow-sofra-sm sm:p-7">
          {error && <div ref={summaryRef} id="auth-form-error" tabIndex={-1} role="alert" className="flex gap-2 rounded-sofra border border-sofra-error/30 bg-sofra-error-soft p-3.5 text-sm leading-6 text-sofra-error outline-none">
            <AlertIcon />
            <div>
              <p className="font-semibold">{error}</p>
              {emailTaken && <p className="text-sofra-ink">Is it yours? <Link {...otherLink} className="font-semibold text-sofra-teal underline underline-offset-4">Sign in instead</Link></p>}
            </div>
          </div>}

          {registerMode && <Field id="auth-name" label="Your name" error={fields.name} hint="Shown on your orders so the restaurant knows who’s collecting.">
            <input id="auth-name" autoComplete="name" maxLength={160} value={values.name} onChange={(event) => update('name', event.target.value)} aria-invalid={Boolean(fields.name)} aria-describedby={describedBy('name', true)} className={fieldClass(Boolean(fields.name))} />
          </Field>}

          <Field id="auth-email" label="Email" error={fields.email}>
            <input id="auth-email" type="email" inputMode="email" autoComplete="email" value={values.email} onChange={(event) => update('email', event.target.value)} aria-invalid={Boolean(fields.email)} aria-describedby={describedBy('email')} className={fieldClass(Boolean(fields.email))} />
          </Field>

          <Field id="auth-password" label="Password" error={fields.password} hint={registerMode ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}>
            <div className="relative">
              <input id="auth-password" type={passwordType} autoComplete={registerMode ? 'new-password' : 'current-password'} value={values.password} onChange={(event) => update('password', event.target.value)} aria-invalid={Boolean(fields.password)} aria-describedby={describedBy('password', registerMode)} className={`${fieldClass(Boolean(fields.password))} pr-20`} />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-1 right-1 rounded-sofra-sm px-3 text-sm font-semibold text-sofra-teal transition-colors duration-200 hover:bg-sofra-teal-soft">{showPassword ? 'Hide' : 'Show'}</button>
            </div>
          </Field>

          {registerMode && <Field id="auth-confirmation" label="Confirm password" error={fields.confirmation}>
            <input id="auth-confirmation" type={passwordType} autoComplete="new-password" value={values.confirmation} onChange={(event) => update('confirmation', event.target.value)} aria-invalid={Boolean(fields.confirmation)} aria-describedby={describedBy('confirmation')} className={fieldClass(Boolean(fields.confirmation))} />
          </Field>}

          {submitting && <p role="status" className="sr-only">{registerMode ? 'Creating your account...' : 'Signing you in...'}</p>}
          <button disabled={submitting} type="submit" className={buttonStyles({ variant: 'primary', size: 'lg', className: 'w-full' })}>{submitting && !demoRole ? (registerMode ? 'Creating account...' : 'Signing in...') : registerMode ? 'Create account' : 'Sign in'}</button>
        </form>

        <p className="mt-6 text-center text-sm text-sofra-muted">{registerMode ? 'Already have an account?' : 'New to Sofra?'} <Link {...otherLink} className="font-semibold text-sofra-teal underline underline-offset-4 hover:text-sofra-paprika-text">{registerMode ? 'Sign in' : 'Create an account'}</Link></p>
      </section>

      <aside aria-label="What your account does" className="mx-auto w-full max-w-md rounded-sofra-lg bg-sofra-teal p-6 text-sofra-on-teal sm:p-8 lg:col-start-1 lg:row-start-1 lg:max-w-none lg:p-10">
        <p className="font-display text-2xl leading-snug sm:text-3xl">Order ahead, pick it up when it’s ready.</p>
        <p className="mt-3 max-w-prose leading-7 text-sofra-on-teal-muted">Local restaurants prepare your order for pickup. Your account keeps track of it from the moment you order.</p>
        <ul className="mt-7 space-y-5">
          <Benefit title="Follow it live" icon={<svg viewBox="0 0 20 20" className="h-5 w-5" {...stroke}><circle cx="10" cy="10" r="7" /><path d="M10 6v4l2.5 1.5" /></svg>}>See when the restaurant accepts your order and starts preparing it.</Benefit>
          <Benefit title="Know when it’s ready" icon={<svg viewBox="0 0 20 20" className="h-5 w-5" {...stroke}><path d="M5.5 8a4.5 4.5 0 0 1 9 0c0 4 1.5 5 1.5 5H4s1.5-1 1.5-5ZM8.5 16a1.6 1.6 0 0 0 3 0" /></svg>}>You get a notification as soon as it can be collected.</Benefit>
          <Benefit title="Pay at the counter" icon={<svg viewBox="0 0 20 20" className="h-5 w-5" {...stroke}><rect x="3" y="5" width="14" height="10" rx="2" /><path d="M3 8.5h14" /></svg>}>Nothing is charged online. You pay when you pick it up.</Benefit>
        </ul>
      </aside>
    </div>
  </main>
}
