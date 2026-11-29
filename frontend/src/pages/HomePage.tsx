import { useCallback, useEffect, useState } from 'react'
import { getHealth } from '../lib/api'
import { Link } from 'react-router-dom'

type ConnectionState = 'loading' | 'connected' | 'error'

export function HomePage() {
  const [connection, setConnection] = useState<ConnectionState>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then(() => { setConnection('connected'); setError('') })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setConnection('error')
        setError(reason instanceof Error ? reason.message : 'The API could not be reached.')
      })
    return () => controller.abort()
  }, [attempt])

  return (
    <main className="flex-1">
      <section className="relative overflow-hidden bg-[#fff5e9]">
        <div className="pointer-events-none absolute -right-20 top-12 h-80 w-80 rounded-full bg-orange-200/50 blur-3xl" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:grid-cols-[1.2fr_0.8fr] md:py-24">
          <div className="relative">
            <p className="mb-5 inline-flex rounded-full bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-orange-700 shadow-sm">Your table starts here</p>
            <h1 className="max-w-2xl text-5xl font-bold leading-[1.08] tracking-tight text-stone-900 sm:text-6xl">Good food, ready when you are.</h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-stone-700">Sofra brings local restaurant menus, pickup orders, and preparation updates together in one simple place.</p>
            <p className="mt-8 text-sm font-medium leading-6 text-stone-600">Browse published menus without an account, then sign in to place and follow a pickup order.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/menu" className="inline-flex min-h-11 items-center rounded-xl bg-orange-700 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2">Browse restaurant menus</Link>
              <Link to="/register" className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 bg-white/80 px-5 py-3 font-semibold text-stone-800 shadow-sm transition hover:border-orange-300 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2">Create an account</Link>
            </div>
          </div>
          <div className="relative rounded-[2rem] border border-orange-200 bg-white p-6 shadow-[0_25px_60px_-30px_rgba(124,45,18,0.35)] sm:p-8">
            <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-100 font-display text-2xl font-bold text-orange-800" aria-hidden="true">S</div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-700">Platform status</p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">The menu is open.</h2>
            <p className="mt-3 leading-7 text-stone-600">Published restaurant menus are live. This preview also checks the connection between the React app and Laravel API.</p>
            <div className="mt-8 rounded-2xl border border-stone-200 bg-stone-50 p-5" role="status" aria-live="polite">
              <div className="flex items-center gap-3">
                <span className={`h-3 w-3 rounded-full ${connection === 'connected' ? 'bg-emerald-500' : connection === 'error' ? 'bg-red-500' : 'animate-pulse bg-amber-500 motion-reduce:animate-none'}`} aria-hidden="true" />
                <span className="font-semibold">{connection === 'connected' ? 'API connected' : connection === 'error' ? 'API unavailable' : 'Checking API connection…'}</span>
              </div>
              {connection === 'error' && <><p className="mt-3 text-sm text-red-700">{error}</p><button className="mt-4 min-h-11 rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700" type="button" onClick={() => { setConnection('loading'); retry() }}>Try again</button></>}
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
