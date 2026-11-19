import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ApiError, staffBranches, type StaffBranch } from '../lib/api'

export function AccountPage() {
  const { user, sessionExpired, updateProfile } = useAuth()
  const [branches, setBranches] = useState<StaffBranch[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [name, setName] = useState(user?.name ?? '')
  const [profileError, setProfileError] = useState('')
  const [profileSuccess, setProfileSuccess] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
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

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingProfile) return
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 160) { setProfileError('Use a display name between 2 and 160 characters.'); setProfileSuccess(''); return }
    setSavingProfile(true); setProfileError(''); setProfileSuccess('')
    try { const profile = await updateProfile(trimmed); setName(profile.name); setProfileSuccess('Your display name was saved.') }
    catch (cause: unknown) {
      if (cause instanceof ApiError && cause.status === 401) { sessionExpired(); return }
      setProfileError(cause instanceof ApiError ? cause.fields.name?.[0] || cause.message : cause instanceof Error ? cause.message : 'Could not save your profile.')
    } finally { setSavingProfile(false) }
  }

  return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 sm:py-20">
    <p className="text-sm font-semibold text-orange-700">Your account</p>
    <h1 className="mt-2 text-4xl font-bold tracking-tight">Hello, {user?.name}</h1>
    <p className="mt-3 text-stone-600">Manage your Sofra identity and authorized workspaces.</p>
    <section className="mt-8 max-w-2xl rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8" aria-labelledby="profile-heading">
      <h2 id="profile-heading" className="text-2xl font-semibold">Profile details</h2>
      <p className="mt-2 text-sm text-stone-600">Your name appears in your account and navigation. Email changes require a separate verification flow.</p>
      <form className="mt-6 grid gap-5" noValidate onSubmit={(event) => void saveName(event)}>
        <div><label htmlFor="profile-name" className="block text-sm font-semibold text-stone-800">Display name</label><input id="profile-name" value={name} onChange={(event) => { setName(event.target.value); setProfileError(''); setProfileSuccess('') }} minLength={2} maxLength={160} required className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900 outline-none transition focus:border-orange-600 focus:ring-2 focus:ring-orange-200 disabled:bg-stone-100" aria-invalid={Boolean(profileError)} aria-describedby={profileError ? 'profile-name-error' : undefined} disabled={savingProfile} />{profileError && <p id="profile-name-error" role="alert" className="mt-2 text-sm text-red-700">{profileError}</p>}</div>
        <div><label htmlFor="profile-email" className="block text-sm font-semibold text-stone-800">Email address</label><input id="profile-email" value={user?.email ?? ''} readOnly aria-describedby="profile-email-help" className="mt-2 w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-stone-600" /><p id="profile-email-help" className="mt-2 text-xs text-stone-500">Read-only until email verification is available.</p></div>
        <div className="flex flex-wrap items-center gap-4"><button type="submit" disabled={savingProfile || name.trim() === user?.name} className="rounded-xl bg-orange-700 px-5 py-3 font-semibold text-white hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-60">{savingProfile ? 'Saving…' : 'Save name'}</button>{profileSuccess && <p role="status" className="text-sm font-semibold text-emerald-700">{profileSuccess}</p>}</div>
      </form>
    </section>
    <div className="mt-7 flex flex-wrap gap-3">
      {user?.is_platform_admin && <Link className="inline-block rounded-xl bg-orange-700 px-5 py-3 font-semibold text-white hover:bg-orange-800" to="/admin/restaurants">Manage restaurants</Link>}
      <Link className="inline-block rounded-xl border border-stone-300 bg-white px-5 py-3 font-semibold text-stone-800 hover:border-orange-300 hover:text-orange-800" to="/menu">Browse public menus</Link>
    </div>
    {staff ? <section id="branches" className="mt-12">
      <h2 className="text-2xl font-semibold">Your branches</h2>
      {status === 'loading' && <p role="status" className="mt-5 text-stone-600">Loading authorized branches…</p>}
      {status === 'error' && <p role="alert" className="mt-5 text-red-700">{error}</p>}
      {status === 'ready' && (branches.length ? <ul className="mt-5 grid gap-4 sm:grid-cols-2">{branches.map((branch) => <li key={branch.id} className="rounded-2xl border border-stone-200 bg-white p-5"><p className="font-semibold">{branch.restaurant.name} · {branch.name}</p><p className="mt-1 text-sm text-stone-600">{branch.city} · {branch.role}</p>{(branch.role === 'manager' || user?.is_platform_admin) && <div className="mt-3 flex flex-wrap gap-4"><Link className="font-semibold text-orange-800 underline" to={`/manage/branches/${branch.id}`}>Manage branch</Link><Link className="font-semibold text-orange-800 underline" to={`/manage/branches/${branch.id}/menu`}>Manage menu</Link><Link className="font-semibold text-orange-800 underline" to={`/manage/branches/${branch.id}/orders`}>Manage orders</Link></div>}{branch.role === 'kitchen' && <div className="mt-3"><Link className="font-semibold text-orange-800 underline" to={`/kitchen/branches/${branch.id}/orders`}>Open kitchen queue</Link></div>}</li>)}</ul> : <p className="mt-5 text-stone-600">No assigned branches yet.</p>)}
    </section> : <section className="mt-12 rounded-2xl border border-orange-100 bg-orange-50 p-6"><h2 className="text-xl font-semibold">Find something good</h2><p className="mt-2 text-stone-700">Browse published menus from local restaurants. Pickup ordering will arrive in a later development day.</p><div className="mt-4 flex flex-wrap gap-4"><Link className="font-semibold text-orange-700 underline" to="/menu">Browse menus</Link><Link className="font-semibold text-orange-700 underline" to="/">Back to Sofra</Link></div></section>}
  </main>
}
