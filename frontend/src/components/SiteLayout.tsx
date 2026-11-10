import { Link, Outlet } from 'react-router-dom'

export function SiteLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fffdf9] text-stone-900">
      <header className="border-b border-stone-200 bg-white/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link to="/" className="flex items-center gap-3 text-xl font-bold tracking-tight" aria-label="Sofra home">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-600 text-xl text-white" aria-hidden="true">S</span>
            Sofra
          </Link>
          <span className="rounded-full border border-stone-200 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-stone-600">Foundation preview</span>
        </div>
      </header>
      <Outlet />
      <footer className="mt-auto border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-stone-600">
          <span>© 2026 Sofra · Restaurant pickup ordering</span>
          <span>Built for Shkolla Digjitale Lipjan</span>
        </div>
      </footer>
    </div>
  )
}
