import { useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'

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
      <header className="border-b border-stone-200 bg-white/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link to="/" className="flex items-center gap-3 text-xl font-bold tracking-tight" aria-label="Sofra home">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-600 text-xl text-white" aria-hidden="true">S</span>
            Sofra
          </Link>
          <nav aria-label="Account" className="flex items-center gap-4 text-sm font-semibold">
            <Link to="/menu" className="text-stone-700 hover:text-orange-700">Menus</Link>
            {!loading && (user ? <>{(user.is_platform_admin || user.memberships.length > 0) && <Link to="/account#branches" className="hidden text-stone-700 hover:text-orange-700 sm:inline">Branches</Link>}<Link to="/account" className="text-stone-700 hover:text-orange-700">Account</Link><button type="button" onClick={handleSignOut} disabled={signingOut} className="rounded-xl bg-stone-900 px-4 py-2 text-white hover:bg-stone-700 disabled:opacity-60">{signingOut ? 'Signing out…' : 'Sign out'}</button></> : <><Link to="/login" className="text-stone-700 hover:text-orange-700">Sign in</Link><Link to="/register" className="rounded-xl bg-orange-600 px-4 py-2 text-white hover:bg-orange-700">Join Sofra</Link></>)}
          </nav>
        </div>
        {signOutError && <p role="alert" className="mx-auto max-w-6xl px-6 pb-3 text-sm text-red-700">{signOutError}</p>}
      </header>
      <Outlet />
      <footer className="mt-auto border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-stone-600">
          <span>© 2026 Sofra · Restaurant pickup ordering</span>
          <span className="flex items-center gap-4"><Link to="/menu" className="font-semibold text-orange-800 hover:text-orange-700">Browse menus</Link><span>Built for Shkolla Digjitale Lipjan</span></span>
        </div>
      </footer>
    </div>
  )
}
