import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { useCart } from '../../cart/context'
import { NotificationCenter } from '../NotificationCenter'
import { BrandMark } from './BrandMark'
import { buttonStyles } from './buttonStyles'
import { customerNavActions } from '../../lib/customer-navigation'

type Props = {
  mainId: string
}

export function SiteHeader({ mainId }: Props) {
  const { user, loading, signOut } = useAuth()
  const { count } = useCart()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const nav = customerNavActions({
    signedIn: Boolean(user),
    isStaff: Boolean(user?.is_platform_admin || user?.memberships.length),
    itemCount: count,
    pathname,
  })
  // Staff workspaces show only the way back to the branches and Sign out.
  const customer = nav.showCustomerLinks
  const authReady = !loading
  // With items in the cart, signing in or joining leads back to it.
  const authState = nav.afterSignIn ? { from: nav.afterSignIn } : undefined

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      await signOut()
      navigate('/login')
    } catch {
      setSignOutError('Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  const navItem = 'rounded-sofra px-3 py-2 text-sm font-semibold text-sofra-muted transition-colors duration-200 hover:text-sofra-paprika-text'
  const activeItem = 'text-sofra-paprika-text'
  const navLinkClass = ({ isActive }: { isActive: boolean }) => `${navItem} ${isActive ? activeItem : ''}`
  const cartClass = 'inline-flex min-h-11 items-center gap-2 rounded-sofra border border-sofra-line-strong px-2.5 text-sm font-semibold text-sofra-teal transition-colors duration-200 hover:border-sofra-teal sm:px-3'
  const cartBadge = 'inline-flex min-w-5 items-center justify-center rounded-sofra bg-sofra-paprika px-1.5 text-[0.65rem] leading-5 tabular-nums text-sofra-on-paprika'
  const navButton = 'inline-flex h-11 w-11 items-center justify-center rounded-sofra border border-sofra-line-strong text-sofra-teal transition-colors duration-200 hover:border-sofra-teal'
  const signOutClass = 'min-h-11 rounded-sofra px-3 text-left text-sm font-semibold text-sofra-muted transition-colors duration-200 hover:text-sofra-paprika-text disabled:cursor-wait disabled:opacity-50'

  return (
    <>
      <a
        href={`#${mainId}`}
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-sofra focus:bg-sofra-paprika focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-sofra-on-paprika"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-sofra-line bg-sofra-ivory shadow-sofra-sm">
        <div className="sofra-container flex min-h-[4.5rem] items-center justify-between gap-2 py-3 sm:gap-3">
          <BrandMark />

          <div className="flex items-center gap-1.5 sm:gap-2">
            <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
              {customer && <NavLink to="/menu" className={navLinkClass}>Menus</NavLink>}
              {nav.showHowItWorks && <Link to="/#how-it-works" className={navItem}>How it works</Link>}
              {authReady && (nav.signedIn ? (
                <>
                  {nav.showStaffBranches && (
                    customer
                      ? <Link to="/account#branches" className={`${navItem} hidden lg:inline-flex`}>Branches</Link>
                      : <Link to="/account#branches" className={navItem}>Your branches</Link>
                  )}
                  {customer && <NavLink to="/account" end className={navLinkClass}>Your orders</NavLink>}
                  <button type="button" onClick={handleSignOut} disabled={signingOut} className={signOutClass}>
                    {signingOut ? 'Signing out...' : 'Sign out'}
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/login" state={authState} className={navLinkClass}>Sign in</NavLink>
                  <Link to="/register" state={authState} className={buttonStyles({ variant: 'primary', size: 'sm' })}>Join Sofra</Link>
                </>
              ))}
            </nav>

            {authReady && nav.signedIn && customer && <NotificationCenter />}

            {customer && <Link to="/cart" className={cartClass} aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
              <span>Cart</span>
              {nav.showCartCount && <span className={cartBadge} aria-hidden="true">{count}</span>}
            </Link>}

            <button
              type="button"
              className={`${navButton} md:hidden`}
              aria-label={open ? 'Close navigation' : 'Open navigation'}
              aria-expanded={open}
              aria-controls="mobile-customer-nav"
              onClick={() => setOpen((value) => !value)}
            >
              {/* An icon, not the word "Menu", so it isn't mistaken for a restaurant's food menu. */}
              <svg viewBox="0 0 20 20" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />}
              </svg>
            </button>
          </div>
        </div>

        {open && (
          <div id="mobile-customer-nav" className="border-t border-sofra-line bg-sofra-ivory">
            <nav aria-label="Mobile" className="sofra-container grid gap-1 py-4">
              {customer && <Link to="/menu" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>Menus</Link>}
              {nav.showHowItWorks && <Link to="/#how-it-works" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>How it works</Link>}
              {authReady && (nav.signedIn ? (
                <>
                  {customer && <Link to="/account" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>Your orders</Link>}
                  {nav.showStaffBranches && (
                    <Link to="/account#branches" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>{customer ? 'Branches' : 'Your branches'}</Link>
                  )}
                  <button type="button" onClick={() => { setOpen(false); void handleSignOut() }} disabled={signingOut} className={signOutClass}>
                    {signingOut ? 'Signing out...' : 'Sign out'}
                  </button>
                </>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2 border-t border-sofra-line pt-4">
                  <Link to="/login" state={authState} onClick={() => setOpen(false)} className={buttonStyles({ variant: 'secondary' })}>Sign in</Link>
                  <Link to="/register" state={authState} onClick={() => setOpen(false)} className={buttonStyles({ variant: 'primary' })}>Join Sofra</Link>
                </div>
              ))}
            </nav>
          </div>
        )}

        {signOutError && <p role="alert" className="sofra-container pb-3 text-sm text-sofra-error">{signOutError}</p>}
      </header>
    </>
  )
}
