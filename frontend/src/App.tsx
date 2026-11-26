import { createBrowserRouter, createRoutesFromElements, Route, RouterProvider } from 'react-router-dom'
import { SiteLayout } from './components/SiteLayout'
import { PublicMenuLayout } from './components/PublicMenuLayout'
import { HomePage } from './pages/HomePage'
import { PublicMenusPage } from './pages/PublicMenusPage'
import { PublicMenuPage } from './pages/PublicMenuPage'
import { AuthProvider } from './auth/AuthContext'
import { AuthPage } from './pages/AuthPage'
import { AccountPage } from './pages/AccountPage'
import { ProtectedRoute } from './components/ProtectedRoute'
import { RestaurantManagementPage } from './pages/RestaurantManagementPage'
import { BranchManagementPage } from './pages/BranchManagementPage'
import { BranchReportsPage } from './pages/BranchReportsPage'
import { MenuManagementPage } from './pages/MenuManagementPage'
import { ManagerOrdersPage } from './pages/ManagerOrdersPage'
import { KitchenOrdersPage } from './pages/KitchenOrdersPage'
import { PickupOrdersPage } from './pages/PickupOrdersPage'
import { OrderTrackingPage } from './pages/OrderTrackingPage'
import { CartPage } from './pages/CartPage'
import { CartProvider } from './cart/CartProvider'

const router = createBrowserRouter(createRoutesFromElements(
      <Route>
        <Route element={<PublicMenuLayout />}>
          <Route path="/menu" element={<PublicMenusPage />} />
          <Route path="/menu/:branchId" element={<PublicMenuPage />} />
          <Route path="/cart" element={<CartPage />} />
        </Route>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route element={<ProtectedRoute />}><Route path="/account" element={<AccountPage />} /><Route path="/orders/:orderId" element={<OrderTrackingPage />} /></Route>
          <Route element={<ProtectedRoute />}><Route path="/admin/restaurants" element={<RestaurantManagementPage />} /><Route path="/manage/branches/:branchId" element={<BranchManagementPage />} /><Route path="/manage/branches/:branchId/menu" element={<MenuManagementPage />} /><Route path="/manage/branches/:branchId/orders" element={<ManagerOrdersPage />} /><Route path="/manage/branches/:branchId/reports" element={<BranchReportsPage />} /><Route path="/kitchen/branches/:branchId/orders" element={<KitchenOrdersPage />} /><Route path="/pickup/branches/:branchId" element={<PickupOrdersPage />} /></Route>
          <Route path="*" element={<main className="mx-auto max-w-6xl px-6 py-24"><h1 className="text-4xl font-semibold">Page not found</h1><p className="mt-4 text-stone-600">That address is not part of Sofra yet.</p><a className="mt-6 inline-block font-semibold text-orange-700 underline" href="/">Return home</a></main>} />
        </Route>
      </Route>
))

function App() {
  return <AuthProvider><CartProvider><RouterProvider router={router} /></CartProvider></AuthProvider>
}

export default App
