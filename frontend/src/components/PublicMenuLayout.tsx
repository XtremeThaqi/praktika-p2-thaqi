import { Link, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useCart } from '../cart/context'

export function PublicMenuLayout() {
  const { user, loading } = useAuth()
  const { count } = useCart()

  return (
    <div className="min-h-screen bg-[#0b0908] text-stone-100">
      <a href="#public-main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-amber-300 focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-stone-950">
        Skip to content
      </a>
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link to="/" aria-label="Sofra home" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-amber-300/35 bg-amber-300/10 font-display text-lg text-amber-200" aria-hidden="true">S</span>
            <span className="hidden text-sm font-semibold uppercase tracking-[0.28em] text-stone-200 sm:inline">Sofra</span>
          </Link>
          <nav aria-label="Sofra menu navigation" className="flex items-center gap-1 whitespace-nowrap text-sm font-semibold sm:gap-2">
            <Link to="/menu" className="rounded-full border border-white/15 px-3 py-2 text-stone-200 transition hover:border-amber-300/40 hover:text-amber-200 sm:px-4"><span className="sm:hidden">Menus</span><span className="hidden sm:inline">Browse menus</span></Link>
            <Link to="/cart" className="rounded-full border border-white/15 px-3.5 py-2 text-stone-200 transition hover:border-amber-300/40 hover:text-amber-200 sm:px-4">Cart{count > 0 ? <><span className="sr-only">, </span><span className="ml-1 tabular-nums text-amber-200">{count}</span></> : null}<span className="sr-only">{count > 0 ? ' items' : ', empty'}</span></Link>
            {!loading && (user
              ? <Link to="/account" className="rounded-full px-2 py-2 text-stone-400 transition hover:text-amber-200 sm:px-3">Account</Link>
              : <Link to="/login" className="rounded-full px-2 py-2 text-stone-400 transition hover:text-amber-200 sm:px-3">Sign in</Link>)}
          </nav>
          <span className="sr-only" role="status" aria-live="polite">{count} {count === 1 ? 'item' : 'items'} in cart</span>
        </div>
      </header>
      <Outlet />
      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-7 text-xs text-stone-400 sm:px-8">
          <span>© 2026 Sofra · Restaurant menus</span>
          <Link to="/" className="font-semibold text-stone-400 transition hover:text-amber-200">Back to Sofra</Link>
        </div>
      </footer>
    </div>
  )
}
