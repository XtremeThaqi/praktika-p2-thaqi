import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { BrandMark } from './BrandMark'
import { showCustomerFooter } from '../../lib/customer-navigation'

export function SiteFooter() {
  const { user } = useAuth()
  const forCustomers = showCustomerFooter({ isStaff: Boolean(user?.is_platform_admin || user?.memberships.length) })
  return (
    <footer className="sofra-on-dark mt-auto border-t border-sofra-on-teal/20 bg-sofra-teal-deep text-sofra-on-teal">
      <div className="sofra-container grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.4fr_1fr_1fr] lg:gap-16">
        <div className="max-w-md">
          <BrandMark surface="dark" />
          <p className="mt-6 text-sm leading-7 text-sofra-on-teal-muted">
            Restaurant menus, pickup ordering and preparation updates in one calm place.
          </p>
          {forCustomers && <p className="mt-4 text-xs leading-6 text-sofra-on-teal-muted">
            Browse without an account. Sign in when you are ready to place a pickup order.
          </p>}
        </div>

        <nav aria-label="Explore Sofra">
          <h2 className="text-sm font-semibold text-sofra-on-teal-muted">Explore</h2>
          <ul className="mt-5 space-y-3 text-sm">
            <li><Link to="/menu" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Restaurant menus</Link></li>
            <li><Link to="/#how-it-works" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">How it works</Link></li>
            {forCustomers && <li><Link to="/cart" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Your cart</Link></li>}
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-semibold text-sofra-on-teal-muted">Account</h2>
          <ul className="mt-5 space-y-3 text-sm">
            {user ? <>
              <li><Link to="/account#orders" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Your orders</Link></li>
              <li><Link to="/account" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Account details</Link></li>
            </> : <>
              <li><Link to="/login" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Sign in</Link></li>
              <li><Link to="/register" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Create an account</Link></li>
              <li><Link to="/account" className="text-sofra-on-teal transition-colors duration-200 hover:text-sofra-saffron">Orders and account</Link></li>
            </>}
          </ul>
          <p className="mt-8 text-xs leading-6 text-sofra-on-teal-muted">
            Lipjan · Built for Shkolla Digjitale Lipjan
          </p>
        </div>
      </div>

      <div className="border-t border-sofra-on-teal/20">
        <div className="sofra-container flex flex-col gap-2 py-5 text-xs text-sofra-on-teal-muted lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <span>© 2026 Sofra · Restaurant pickup ordering</span>
          <span data-demo-note><span className="font-semibold text-sofra-on-teal">Demo data:</span> the restaurants, dishes, orders and accounts shown here are fictional.</span>
          <span>Prices and availability are published by each restaurant branch.</span>
        </div>
      </div>
    </footer>
  )
}
