import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { SiteLayout } from './components/SiteLayout'
import { HomePage } from './pages/HomePage'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<main className="mx-auto max-w-6xl px-6 py-24"><h1 className="text-4xl font-semibold">Page not found</h1><p className="mt-4 text-stone-600">That address is not part of Sofra yet.</p><a className="mt-6 inline-block font-semibold text-orange-700 underline" href="/">Return home</a></main>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
