import { useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { NotificationCenter } from './NotificationCenter'

export function SiteLayout() {
  const { user, loading, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const navigate = useNavigate()
  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError('')
    try { await signOut(); navigate('/login') }
    catch { setSignOutError('Could not sign out. Please try again.') }
    finally { setSigningOut(false) }
  }
  return (
    <div className="flex min-h-screen flex-col bg-[#fffdf9] text-stone-900">
      <a href="#site-main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-orange-700 focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-white">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-[#fffdf9]/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-3 rounded-xl text-xl font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2" aria-label="Sofra home">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-700 font-display text-xl text-white shadow-sm" aria-hidden="true">S</span>
            Sofra
          </Link>
          {user && !loading && <NotificationCenter />}
          <nav aria-label="Main" className="flex w-full flex-wrap items-center gap-1 text-sm font-semibold sm:w-auto sm:justify-end sm:gap-2">
            <Link to="/menu" className="rounded-lg px-2.5 py-2 text-stone-700 transition hover:bg-orange-50 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:px-3">Menus</Link>
            {!loading && (user ? <>{(user.is_platform_admin || user.memberships.length > 0) && <Link to="/account#branches" className="hidden rounded-lg px-3 py-2 text-stone-700 transition hover:bg-orange-50 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:inline">Branches</Link>}<Link to="/account" className="rounded-lg px-2.5 py-2 text-stone-700 transition hover:bg-orange-50 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:px-3">Account</Link><button type="button" onClick={handleSignOut} disabled={signingOut} className="min-h-11 rounded-xl bg-stone-900 px-3.5 py-2 font-semibold text-white transition hover:bg-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 sm:px-4">{signingOut ? 'Signing out…' : 'Sign out'}</button></> : <><Link to="/login" className="rounded-lg px-2.5 py-2 text-stone-700 transition hover:bg-orange-50 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:px-3">Sign in</Link><Link to="/register" className="min-h-11 rounded-xl bg-orange-700 px-3.5 py-2 font-semibold text-white transition hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 sm:px-4">Join Sofra</Link></>)}
          </nav>
        </div>
        {signOutError && <p role="alert" className="mx-auto max-w-6xl px-4 pb-3 text-sm text-red-700 sm:px-6">{signOutError}</p>}
      </header>
      <div id="site-main" tabIndex={-1} className="flex flex-1 flex-col outline-none"><Outlet /></div>
      <footer className="mt-auto border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-stone-600 sm:px-6">
          <span>© 2026 Sofra · Restaurant pickup ordering</span>
          <span className="flex items-center gap-4"><Link to="/menu" className="font-semibold text-orange-800 hover:text-orange-700">Browse menus</Link><span>Built for Shkolla Digjitale Lipjan</span></span>
        </div>
      </footer>
    </div>
  )
}
