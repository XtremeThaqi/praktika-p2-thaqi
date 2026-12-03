import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { useCart } from '../../cart/context'
import { NotificationCenter } from '../NotificationCenter'
import { BrandMark } from './BrandMark'
import { buttonStyles } from './buttonStyles'
import { customerNavActions } from '../../lib/customer-navigation'

type Props = {
  variant?: 'light' | 'dark'
  mainId: string
}

export function SiteHeader({ variant = 'light', mainId }: Props) {
  const { user, loading, signOut } = useAuth()
  const { count } = useCart()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const navigate = useNavigate()
  const dark = variant === 'dark'
  const nav = customerNavActions({
    signedIn: Boolean(user),
    isStaff: Boolean(user?.is_platform_admin || user?.memberships.length),
    itemCount: count,
  })
  const authReady = !loading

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

  const headerClass = dark
    ? 'sofra-on-dark sticky top-0 z-40 border-b border-sofra-ivory/15 bg-sofra-teal-deep/95 backdrop-blur'
    : 'sticky top-0 z-40 border-b border-sofra-line bg-sofra-ivory/95 backdrop-blur'
  const navItem = dark
    ? 'rounded-sofra px-3 py-2 text-sm font-semibold text-sofra-ivory/70 transition-colors duration-200 hover:text-sofra-ivory'
    : 'rounded-sofra px-3 py-2 text-sm font-semibold text-sofra-ink/75 transition-colors duration-200 hover:text-sofra-burgundy'
  const activeItem = dark ? 'text-sofra-ivory' : 'text-sofra-burgundy'
  const navLinkClass = ({ isActive }: { isActive: boolean }) => `${navItem} ${isActive ? activeItem : ''}`
  const cartClass = dark
    ? 'inline-flex min-h-11 items-center gap-2 rounded-sofra border border-sofra-ivory/25 px-2.5 text-sm font-semibold text-sofra-ivory sm:px-3 transition-colors duration-200 hover:border-sofra-ivory/55'
    : 'inline-flex min-h-11 items-center gap-2 rounded-sofra border border-sofra-teal/25 px-2.5 text-sm font-semibold text-sofra-teal sm:px-3 transition-colors duration-200 hover:border-sofra-teal/55'
  const cartBadge = dark
    ? 'inline-flex min-w-5 items-center justify-center rounded-sofra bg-sofra-ivory px-1.5 text-[0.65rem] leading-5 tabular-nums text-sofra-teal'
    : 'inline-flex min-w-5 items-center justify-center rounded-sofra bg-sofra-teal px-1.5 text-[0.65rem] leading-5 tabular-nums text-sofra-ivory'
  const menuButton = dark
    ? 'inline-flex min-h-11 items-center rounded-sofra border border-sofra-ivory/25 px-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-sofra-ivory sm:px-3'
    : 'inline-flex min-h-11 items-center rounded-sofra border border-sofra-teal/25 px-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-sofra-teal sm:px-3'
  const mobilePanel = dark ? 'border-t border-sofra-ivory/15 bg-sofra-teal-deep' : 'border-t border-sofra-line bg-sofra-ivory'
  const signOutClass = dark
    ? 'min-h-11 rounded-sofra px-3 text-left text-sm font-semibold text-sofra-ivory/70 transition-colors duration-200 hover:text-sofra-ivory disabled:cursor-wait disabled:opacity-50'
    : 'min-h-11 rounded-sofra px-3 text-left text-sm font-semibold text-sofra-ink/75 transition-colors duration-200 hover:text-sofra-burgundy disabled:cursor-wait disabled:opacity-50'
  const joinClass = dark ? buttonStyles({ variant: 'inverse', size: 'sm' }) : buttonStyles({ variant: 'primary', size: 'sm' })

  return (
    <>
      <a
        href={`#${mainId}`}
        className={dark
          ? 'sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-sofra focus:bg-sofra-ivory focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-sofra-teal'
          : 'sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-sofra focus:bg-sofra-burgundy focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-sofra-ivory'}
      >
        Skip to content
      </a>

      <header className={headerClass}>
        <div className="sofra-container flex min-h-[4.5rem] items-center justify-between gap-2 py-3 sm:gap-3">
          <BrandMark surface={variant} />

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link to="/cart" className={cartClass} aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
              <span>Cart</span>
              {nav.showCartCount && <span className={cartBadge} aria-hidden="true">{count}</span>}
            </Link>

            <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
              <NavLink to="/menu" className={navLinkClass}>Menus</NavLink>
              <Link to="/#how-it-works" className={navItem}>How it works</Link>
              {authReady && (nav.signedIn ? (
                <>
                  {nav.showStaffBranches && (
                    <Link to="/account#branches" className={`${navItem} hidden lg:inline-flex`}>Branches</Link>
                  )}
                  <NavLink to="/account" className={navLinkClass}>Account</NavLink>
                  <NotificationCenter tone={variant} />
                  <button type="button" onClick={handleSignOut} disabled={signingOut} className={signOutClass}>
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={navLinkClass}>Sign in</NavLink>
                  <Link to="/register" className={joinClass}>Join Sofra</Link>
                </>
              ))}
            </nav>

            <button
              type="button"
              className={`${menuButton} md:hidden`}
              aria-expanded={open}
              aria-controls="mobile-customer-nav"
              onClick={() => setOpen((value) => !value)}
            >
              {open ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>

        {open && (
          <div id="mobile-customer-nav" className={mobilePanel}>
            <nav aria-label="Mobile" className="sofra-container grid gap-1 py-4">
              <Link to="/menu" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>Menus</Link>
              <Link to="/#how-it-works" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>How it works</Link>
              {authReady && (nav.signedIn ? (
                <>
                  <Link to="/account#orders" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>Orders</Link>
                  <Link to="/account" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>Account</Link>
                  {nav.showStaffBranches && (
                    <Link to="/account#branches" onClick={() => setOpen(false)} className={`${navItem} min-h-11 text-base`}>Branches</Link>
                  )}
                  <div className="border-t border-sofra-ivory/10 pt-2">
                    <NotificationCenter tone={variant} />
                  </div>
                  <button type="button" onClick={() => { setOpen(false); void handleSignOut() }} disabled={signingOut} className={signOutClass}>
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2 border-t border-sofra-line/60 pt-4">
                  <Link to="/login" onClick={() => setOpen(false)} className={buttonStyles({ variant: dark ? 'outlineInverse' : 'secondary' })}>Sign in</Link>
                  <Link to="/register" onClick={() => setOpen(false)} className={joinClass}>Join Sofra</Link>
                </div>
              ))}
            </nav>
          </div>
        )}

        {signOutError && <p role="alert" className={`sofra-container pb-3 text-sm ${dark ? 'text-sofra-ivory' : 'text-sofra-burgundy'}`}>{signOutError}</p>}
      </header>
    </>
  )
}
