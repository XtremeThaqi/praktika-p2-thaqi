import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ApiError, staffBranches, type StaffBranch } from '../lib/api'

export function AccountPage() {
  const { user, sessionExpired } = useAuth()
  const [branches, setBranches] = useState<StaffBranch[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const staff = Boolean(user?.is_platform_admin || user?.memberships.length)

  useEffect(() => {
    if (!staff) return
    let active = true
    staffBranches().then((data) => { if (active) { setBranches(data); setStatus('ready') } }).catch((cause: unknown) => {
      if (!active) return
      if (cause instanceof ApiError && cause.status === 401) { sessionExpired(); return }
      setError(cause instanceof Error ? cause.message : 'Could not load branches.')
      setStatus('error')
    })
    return () => { active = false }
  }, [staff, sessionExpired])

  return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 sm:py-20">
    <p className="text-sm font-semibold text-orange-700">Your account</p>
    <h1 className="mt-2 text-4xl font-bold tracking-tight">Hello, {user?.name}</h1>
    <p className="mt-3 text-stone-600">{user?.email}</p>
    {user?.is_platform_admin && <Link className="mt-7 inline-block rounded-xl bg-orange-700 px-5 py-3 font-semibold text-white hover:bg-orange-800" to="/admin/restaurants">Manage restaurants</Link>}
    {staff ? <section id="branches" className="mt-12">
      <h2 className="text-2xl font-semibold">Your branches</h2>
      {status === 'loading' && <p role="status" className="mt-5 text-stone-600">Loading authorized branches…</p>}
      {status === 'error' && <p role="alert" className="mt-5 text-red-700">{error}</p>}
      {status === 'ready' && (branches.length ? <ul className="mt-5 grid gap-4 sm:grid-cols-2">{branches.map((branch) => <li key={branch.id} className="rounded-2xl border border-stone-200 bg-white p-5"><p className="font-semibold">{branch.restaurant.name} · {branch.name}</p><p className="mt-1 text-sm text-stone-600">{branch.city} · {branch.role}</p>{(branch.role === 'manager' || user?.is_platform_admin) && <div className="mt-3 flex flex-wrap gap-4"><Link className="font-semibold text-orange-800 underline" to={`/manage/branches/${branch.id}`}>Manage branch</Link><Link className="font-semibold text-orange-800 underline" to={`/manage/branches/${branch.id}/menu`}>Manage menu</Link></div>}</li>)}</ul> : <p className="mt-5 text-stone-600">No assigned branches yet.</p>)}
    </section> : <section className="mt-12 rounded-2xl border border-orange-100 bg-orange-50 p-6"><h2 className="text-xl font-semibold">You’re ready for what’s next</h2><p className="mt-2 text-stone-700">Restaurant discovery and pickup ordering will arrive in later development days.</p><Link className="mt-4 inline-block font-semibold text-orange-700 underline" to="/">Back to Sofra</Link></section>}
  </main>
}
