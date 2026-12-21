import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, createRoutesFromElements, Link, Outlet, Route, RouterProvider, ScrollRestoration } from 'react-router-dom'
import { SiteLayout } from './components/SiteLayout'
import { PublicMenuLayout } from './components/PublicMenuLayout'
import { HomePage } from './pages/HomePage'
import { AuthProvider } from './auth/AuthContext'
import { AuthPage } from './pages/AuthPage'
import { ProtectedRoute } from './components/ProtectedRoute'
import { CartProvider } from './cart/CartProvider'
import { RouteError } from './components/RouteError'
import { RouteFallback } from './components/RouteFallback'
import { ServerWakeNotice } from './components/ServerWakeNotice'
import { buttonStyles } from './components/ui/buttonStyles'

/**
 * Pages are split by route so the entry chunk only carries the shared shell,
 * authentication and cart state. Customer/staff workspaces load on demand;
 * the realtime transport (Echo/Pusher) and the QR renderer leave the entry
 * chunk with the pages that actually use them.
 */
const PublicMenusPage = lazy(() => import('./pages/PublicMenusPage').then((module) => ({ default: module.PublicMenusPage })))
const PublicMenuPage = lazy(() => import('./pages/PublicMenuPage').then((module) => ({ default: module.PublicMenuPage })))
const CartPage = lazy(() => import('./pages/CartPage').then((module) => ({ default: module.CartPage })))
const AccountPage = lazy(() => import('./pages/AccountPage').then((module) => ({ default: module.AccountPage })))
const OrderTrackingPage = lazy(() => import('./pages/OrderTrackingPage').then((module) => ({ default: module.OrderTrackingPage })))
const RestaurantManagementPage = lazy(() => import('./pages/RestaurantManagementPage').then((module) => ({ default: module.RestaurantManagementPage })))
const BranchManagementPage = lazy(() => import('./pages/BranchManagementPage').then((module) => ({ default: module.BranchManagementPage })))
const MenuManagementPage = lazy(() => import('./pages/MenuManagementPage').then((module) => ({ default: module.MenuManagementPage })))
const ManagerOrdersPage = lazy(() => import('./pages/ManagerOrdersPage').then((module) => ({ default: module.ManagerOrdersPage })))
const KitchenOrdersPage = lazy(() => import('./pages/KitchenOrdersPage').then((module) => ({ default: module.KitchenOrdersPage })))
const PickupOrdersPage = lazy(() => import('./pages/PickupOrdersPage').then((module) => ({ default: module.PickupOrdersPage })))
const AdminOverviewPage = lazy(() => import('./pages/AdminOverviewPage').then((module) => ({ default: module.AdminOverviewPage })))
const BranchOverviewPage = lazy(() => import('./pages/BranchOverviewPage').then((module) => ({ default: module.BranchOverviewPage })))
const BranchReportsPage = lazy(() => import('./pages/BranchReportsPage').then((module) => ({ default: module.BranchReportsPage })))
const BranchStaffPage = lazy(() => import('./pages/BranchStaffPage').then((module) => ({ default: module.BranchStaffPage })))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage').then((module) => ({ default: module.AdminUsersPage })))
const BusinessCategoriesPage = lazy(() => import('./pages/BusinessCategoriesPage').then((module) => ({ default: module.BusinessCategoriesPage })))

/** One Suspense boundary per page keeps the active layout mounted while a chunk loads. */
function Page({ dark = false, children }: { dark?: boolean; children: ReactNode }) {
  return <Suspense fallback={<RouteFallback dark={dark} />}>{children}</Suspense>
}

/**
 * A client-side navigation keeps the browser's scroll offset unless something
 * resets it. React Router's ScrollRestoration opens a new page at the top,
 * restores the offset on Back/Forward and scrolls to a #hash element when it
 * is on the page; pages that load their content first follow the hash
 * themselves (the public menu does).
 */
function Root() {
  return <><ScrollRestoration /><Outlet /></>
}

const router = createBrowserRouter(createRoutesFromElements(
  <Route element={<Root />} errorElement={<RouteError />}>
    <Route element={<PublicMenuLayout />}>
      <Route path="/menu" element={<Page><PublicMenusPage /></Page>} />
      <Route path="/menu/:branchId" element={<Page><PublicMenuPage /></Page>} />
      <Route path="/cart" element={<Page><CartPage /></Page>} />
    </Route>
    <Route element={<SiteLayout />}>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<ProtectedRoute />}><Route path="/account" element={<Page><AccountPage /></Page>} /><Route path="/orders/:orderId" element={<Page><OrderTrackingPage /></Page>} /></Route>
      <Route element={<ProtectedRoute />}><Route path="/admin/overview" element={<Page><AdminOverviewPage /></Page>} /><Route path="/admin/restaurants" element={<Page><RestaurantManagementPage /></Page>} /><Route path="/admin/categories" element={<Page><BusinessCategoriesPage /></Page>} /><Route path="/admin/users" element={<Page><AdminUsersPage /></Page>} /><Route path="/manage/branches/:branchId" element={<Page><BranchManagementPage /></Page>} /><Route path="/manage/branches/:branchId/menu" element={<Page><MenuManagementPage /></Page>} /><Route path="/manage/branches/:branchId/orders" element={<Page><ManagerOrdersPage /></Page>} /><Route path="/manage/branches/:branchId/overview" element={<Page><BranchOverviewPage /></Page>} /><Route path="/manage/branches/:branchId/reports" element={<Page><BranchReportsPage /></Page>} /><Route path="/manage/branches/:branchId/staff" element={<Page><BranchStaffPage /></Page>} /><Route path="/kitchen/branches/:branchId/orders" element={<Page><KitchenOrdersPage /></Page>} /><Route path="/pickup/branches/:branchId" element={<Page><PickupOrdersPage /></Page>} /></Route>
      <Route path="*" element={<main className="sofra-container flex-1 py-24"><p className="text-sm font-semibold text-sofra-paprika-text">Error 404</p><h1 className="mt-4 font-display text-4xl leading-tight text-sofra-teal sm:text-5xl">Page not found</h1><p className="mt-4 text-sofra-muted">There’s no page at this address. It may have moved, or the link may be wrong.</p><div className="mt-8 flex flex-wrap items-center gap-3"><Link className={buttonStyles()} to="/menu">Find a restaurant</Link><Link className={buttonStyles({ variant: 'text' })} to="/">Return home</Link></div></main>} />
    </Route>
  </Route>
))

function App() {
  return <AuthProvider><CartProvider><RouterProvider router={router} /><ServerWakeNotice /></CartProvider></AuthProvider>
}

export default App
