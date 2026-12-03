import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { BrandMark } from './BrandMark'

export function SiteFooter() {
  const { user } = useAuth()
  return (
    <footer className="sofra-on-dark mt-auto border-t border-sofra-ivory/15 bg-sofra-teal-deep text-sofra-ivory">
      <div className="sofra-container grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.4fr_1fr_1fr] lg:gap-16">
        <div className="max-w-md">
          <BrandMark surface="dark" />
          <p className="mt-6 text-sm leading-7 text-sofra-ivory/65">
            Restaurant menus, pickup ordering and preparation updates in one calm place.
          </p>
          <p className="mt-4 text-xs leading-6 text-sofra-ivory/45">
            Browse without an account. Sign in when you are ready to place a pickup order.
          </p>
        </div>

        <nav aria-label="Explore Sofra">
          <h2 className="sofra-eyebrow text-sofra-ivory/45">Explore</h2>
          <ul className="mt-5 space-y-3 text-sm">
            <li><Link to="/menu" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Published menus</Link></li>
            <li><Link to="/#how-it-works" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">How ordering works</Link></li>
            <li><Link to="/cart" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Your cart</Link></li>
          </ul>
        </nav>

        <div>
          <h2 className="sofra-eyebrow text-sofra-ivory/45">Account</h2>
          <ul className="mt-5 space-y-3 text-sm">
            {user ? <>
              <li><Link to="/account#orders" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Your orders</Link></li>
              <li><Link to="/account" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Account details</Link></li>
            </> : <>
              <li><Link to="/login" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Sign in</Link></li>
              <li><Link to="/register" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Create an account</Link></li>
              <li><Link to="/account" className="text-sofra-ivory/80 transition-colors duration-200 hover:text-sofra-ivory">Orders and account</Link></li>
            </>}
          </ul>
          <p className="mt-8 text-xs leading-6 text-sofra-ivory/45">
            Lipjan · Built for Shkolla Digjitale Lipjan
          </p>
        </div>
      </div>

      <div className="border-t border-sofra-ivory/15">
        <div className="sofra-container flex flex-col gap-2 py-5 text-xs text-sofra-ivory/45 sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Sofra · Restaurant pickup ordering</span>
          <span>Prices and availability are published by each restaurant branch.</span>
        </div>
      </div>
    </footer>
  )
}
