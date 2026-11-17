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
import { MenuManagementPage } from './pages/MenuManagementPage'

const router = createBrowserRouter(createRoutesFromElements(
      <Route>
        <Route element={<PublicMenuLayout />}>
          <Route path="/menu" element={<PublicMenusPage />} />
          <Route path="/menu/:branchId" element={<PublicMenuPage />} />
        </Route>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route element={<ProtectedRoute />}><Route path="/account" element={<AccountPage />} /></Route>
          <Route element={<ProtectedRoute />}><Route path="/admin/restaurants" element={<RestaurantManagementPage />} /><Route path="/manage/branches/:branchId" element={<BranchManagementPage />} /><Route path="/manage/branches/:branchId/menu" element={<MenuManagementPage />} /></Route>
          <Route path="*" element={<main className="mx-auto max-w-6xl px-6 py-24"><h1 className="text-4xl font-semibold">Page not found</h1><p className="mt-4 text-stone-600">That address is not part of Sofra yet.</p><a className="mt-6 inline-block font-semibold text-orange-700 underline" href="/">Return home</a></main>} />
        </Route>
      </Route>
))

function App() {
  return <AuthProvider><RouterProvider router={router} /></AuthProvider>
}

export default App
