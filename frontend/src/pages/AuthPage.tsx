import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ApiError } from '../lib/api'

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

  if (loading) return <main className="mx-auto w-full max-w-6xl px-6 py-20" role="status">Checking your session…</main>
  if (user) return <Navigate to="/account" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setFields({})
    if (mode === 'register' && password !== confirmation) { setError('Passwords do not match.'); return }
    setSubmitting(true)
    try {
      if (mode === 'login') await signIn(email, password)
      else await signUp(name, email, password, confirmation)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from.startsWith('/') && !from.startsWith('//') ? from : '/account', { replace: true })
    } catch (cause) {
      if (cause instanceof ApiError) {
        setError(cause.status === 419 ? 'Your session expired. Please try again.' : cause.message)
        setFields(cause.fields)
      } else setError('Something went wrong. Please try again.')
    } finally { setSubmitting(false) }
  }

  const registerMode = mode === 'register'
  return <main className="flex-1 bg-[#fff7ef] px-5 py-12 sm:py-20">
    <section className="mx-auto w-full max-w-md rounded-3xl border border-orange-100 bg-white p-7 shadow-[0_20px_60px_-35px_rgba(124,45,18,.3)] sm:p-10">
      <p className="text-sm font-semibold text-orange-700">Sofra account</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">{registerMode ? 'Create your account' : 'Welcome back'}</h1>
      <p className="mt-3 text-stone-600">{registerMode ? 'Join Sofra to prepare for restaurant pickup ordering.' : 'Sign in to your Sofra account.'}</p>
      <form onSubmit={submit} className="mt-8 space-y-5">
        {registerMode && <label className="block text-sm font-semibold">Name<input autoComplete="name" required minLength={2} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} className="mt-2 block w-full rounded-xl border border-stone-300 px-4 py-3 font-normal focus:border-orange-600" />{fields.name && <span className="mt-1 block text-red-700">{fields.name[0]}</span>}</label>}
        <label className="block text-sm font-semibold">Email<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 block w-full rounded-xl border border-stone-300 px-4 py-3 font-normal focus:border-orange-600" />{fields.email && <span className="mt-1 block text-red-700">{fields.email[0]}</span>}</label>
        <label className="block text-sm font-semibold">Password<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} required minLength={registerMode ? 12 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 block w-full rounded-xl border border-stone-300 px-4 py-3 font-normal focus:border-orange-600" />{fields.password && <span className="mt-1 block text-red-700">{fields.password[0]}</span>}</label>
        {registerMode && <label className="block text-sm font-semibold">Confirm password<input type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-2 block w-full rounded-xl border border-stone-300 px-4 py-3 font-normal focus:border-orange-600" /></label>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button disabled={submitting} type="submit" className="w-full rounded-xl bg-orange-600 px-5 py-3 font-semibold text-white hover:bg-orange-700 disabled:cursor-wait disabled:opacity-60">{submitting ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'}</button>
      </form>
      <p className="mt-7 text-center text-sm text-stone-600">{registerMode ? 'Already have an account?' : 'New to Sofra?'} <Link className="font-semibold text-orange-700 underline underline-offset-4" to={registerMode ? '/login' : '/register'}>{registerMode ? 'Sign in' : 'Create an account'}</Link></p>
    </section>
  </main>
}
