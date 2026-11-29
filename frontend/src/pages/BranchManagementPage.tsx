import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Feedback, Field } from '../components/ManagementUI'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Branch, type Interval, type PickupSettings } from '../lib/management'

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const emptyInterval: Interval = { weekday: 1, opens_at: '09:00', closes_at: '17:00', closes_next_day: false }
type ProfileDraft = Pick<Branch, 'name' | 'slug' | 'address_line_1' | 'city' | 'timezone'> & { address_line_2: string; postal_code: string; contact_email: string; contact_phone: string; latitude: string; longitude: string; pickup_instructions: string }

export function BranchManagementPage() {
  const { branchId } = useParams()

  return <BranchManagementContent key={branchId} branchId={branchId} />
}

function BranchManagementContent({ branchId }: { branchId?: string }) {
  const id = Number(branchId)
  const { user } = useAuth()
  const [branch, setBranch] = useState<Branch | null>(null)
  const [profile, setProfile] = useState<ProfileDraft | null>(null)
  const [hours, setHours] = useState<Interval[]>([])
  const [settings, setSettings] = useState<PickupSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [pendingAction, setPendingAction] = useState<'suspend' | 'reactivate' | null>(null)
  const loadRequest = useRef(0)

  const load = useCallback(async () => {
    const request = ++loadRequest.current
    setLoading(true); setError('')
    try {
      const [b, h, s] = await Promise.all([management.branch(id), management.hours(id), management.settings(id)])
      if (request !== loadRequest.current) return
      setBranch(b); setHours(h); setSettings(s)
      setProfile({ name: b.name, slug: b.slug, address_line_1: b.address_line_1, address_line_2: b.address_line_2 || '', city: b.city, postal_code: b.postal_code || '', contact_email: b.contact_email || '', contact_phone: b.contact_phone || '', latitude: b.latitude || '', longitude: b.longitude || '', pickup_instructions: b.pickup_instructions || '', timezone: b.timezone })
    } catch (cause) { if (request === loadRequest.current) setError(errorMessage(cause)) }
    finally { if (request === loadRequest.current) setLoading(false) }
  }, [id])
  useEffect(() => {
    if (!Number.isInteger(id) || id < 1) return
    let active = true
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [id, load])

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); if (!profile) return
    const request = loadRequest.current
    setBusy(true); setError(''); setSuccess('')
    const body = { ...profile, address_line_2: profile.address_line_2 || null, postal_code: profile.postal_code || null, contact_email: profile.contact_email || null, contact_phone: profile.contact_phone || null, latitude: profile.latitude === '' ? null : Number(profile.latitude), longitude: profile.longitude === '' ? null : Number(profile.longitude), pickup_instructions: profile.pickup_instructions || null }
    try { const updated = await management.updateBranch(id, body); if (request === loadRequest.current) { setBranch(updated); setSuccess('Branch profile saved.') } }
    catch (cause) { if (request === loadRequest.current) setError(errorMessage(cause)) }
    finally { if (request === loadRequest.current) setBusy(false) }
  }

  async function saveHours(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    const request = loadRequest.current
    try { const updated = await management.saveHours(id, hours); if (request === loadRequest.current) { setHours(updated); setSuccess('Weekly opening hours saved.') } }
    catch (cause) { if (request === loadRequest.current) setError(errorMessage(cause)) }
    finally { if (request === loadRequest.current) setBusy(false) }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault(); if (!settings) return
    const request = loadRequest.current
    setBusy(true); setError(''); setSuccess('')
    try { const updated = await management.saveSettings(id, settings); if (request === loadRequest.current) { setSettings(updated); setSuccess('Pickup settings saved.') } }
    catch (cause) { if (request === loadRequest.current) setError(errorMessage(cause)) }
    finally { if (request === loadRequest.current) setBusy(false) }
  }

  async function confirmStatus(reason?: string) {
    if (!pendingAction) return
    const request = loadRequest.current
    const updated = await management.branchAction(id, pendingAction, reason)
    if (request === loadRequest.current) {
      setBranch(updated)
      setSuccess(`Branch ${pendingAction === 'suspend' ? 'suspended' : 'reactivated'}.`)
    }
  }

  if (!Number.isInteger(id) || id < 1) return <main className="mx-auto max-w-6xl px-6 py-14">Invalid branch address.</main>
  return <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <nav aria-label="Branch management" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-orange-800">
      <Link to={user?.is_platform_admin ? '/admin/restaurants' : '/account'} className="underline underline-offset-4">← Back to {user?.is_platform_admin ? 'restaurants' : 'account'}</Link>
      <Link to={`/manage/branches/${id}/menu`} className="underline underline-offset-4">Manage menu</Link>
      <Link to={`/manage/branches/${id}/orders`} className="underline underline-offset-4">Manage orders</Link>
      <Link to={`/manage/branches/${id}/reports`} className="underline underline-offset-4">Reports</Link>
    </nav>
    {loading ? <p role="status" className="mt-8 text-stone-600">Loading branch management…</p> : !branch || !profile || !settings ? <div className="mt-8"><Feedback error={error || 'This branch is unavailable.'} /><button className={`${ui.secondary} mt-4`} onClick={() => void load()}>Retry</button></div> : <>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-5"><div><p className="text-sm font-semibold text-orange-800">{branch.restaurant.name}</p><h1 tabIndex={-1} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{branch.name}</h1><p className="mt-2 text-stone-700">{branch.city} · {branch.status} · {branch.timezone}</p></div>{user?.is_platform_admin && <button disabled={busy} className={branch.status === 'active' ? ui.danger : ui.primary} onClick={() => setPendingAction(branch.status === 'active' ? 'suspend' : 'reactivate')}>{branch.status === 'active' ? 'Suspend branch' : 'Reactivate branch'}</button>}</div>
      <div className="mt-6"><Feedback error={error} success={success} />{busy && <p role="status" className="mt-2 text-sm text-stone-600">Saving changes…</p>}</div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2"><section className={ui.card}><h2 className="text-xl font-bold">Branch profile</h2><p className="mt-1 text-sm text-stone-600">Contact details and pickup location.</p><form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveProfile(event)}>
        {([['name', 'Name'], ['slug', 'Slug'], ['address_line_1', 'Street address'], ['address_line_2', 'Address line 2'], ['city', 'City'], ['postal_code', 'Postal code'], ['contact_phone', 'Phone'], ['contact_email', 'Email'], ['latitude', 'Latitude'], ['longitude', 'Longitude'], ['timezone', 'Timezone']] as const).map(([key, label]) => <Field key={key} label={label}><input className={ui.input} type={key === 'contact_email' ? 'email' : key === 'latitude' || key === 'longitude' ? 'number' : 'text'} step={key === 'latitude' || key === 'longitude' ? 'any' : undefined} required={['name', 'slug', 'address_line_1', 'city', 'timezone'].includes(key)} value={profile[key]} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} /></Field>)}
        <div className="sm:col-span-2"><Field label="Pickup instructions"><textarea rows={3} className={ui.input} value={profile.pickup_instructions} onChange={(event) => setProfile({ ...profile, pickup_instructions: event.target.value })} /></Field></div><div className="sm:col-span-2"><button disabled={busy} className={ui.primary}>Save branch profile</button></div></form></section>
        <div className="space-y-5"><section className={ui.card}><h2 className="text-xl font-bold">Pickup settings</h2><p className="mt-1 text-sm text-stone-600">These limits will guide scheduled pickup allocation in a later release.</p><form onSubmit={(event) => void saveSettings(event)} className="mt-5 grid gap-4 sm:grid-cols-2"><label className="flex items-center gap-3 text-sm font-semibold text-stone-800 sm:col-span-2"><input type="checkbox" checked={settings.pickup_enabled} onChange={(event) => setSettings({ ...settings, pickup_enabled: event.target.checked })} />Accept new pickup orders</label>{([['max_pickup_orders_per_slot', 'Maximum orders per slot', 1, 100], ['advance_booking_days', 'Booking window (days)', 1, 30], ['default_prep_minutes', 'Default preparation (minutes)', 1, 240]] as const).map(([key, label, min, max]) => <Field key={key} label={label}><input required type="number" min={min} max={max} className={ui.input} value={settings[key]} onChange={(event) => setSettings({ ...settings, [key]: Number(event.target.value) })} /></Field>)}<Field label="Slot interval"><select className={ui.input} value={settings.slot_interval_minutes} onChange={(event) => setSettings({ ...settings, slot_interval_minutes: Number(event.target.value) })}>{[5, 10, 15, 20, 30, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></Field><div className="sm:col-span-2"><button disabled={busy} className={ui.primary}>Save pickup settings</button></div></form></section>
          <section className={ui.card}><h2 className="text-xl font-bold">Opening hours</h2><p className="mt-1 text-sm text-stone-600">All times use {branch.timezone}. Add intervals for open days; no intervals means closed. Overnight intervals close the following day.</p><form onSubmit={(event) => void saveHours(event)} className="mt-5 space-y-4">{hours.map((interval, index) => <div key={index} className="grid gap-2 rounded-xl border border-stone-200 p-3 sm:grid-cols-[1.3fr_1fr_1fr_auto]"><label className="text-xs font-semibold text-stone-700">Day<select className={ui.input} value={interval.weekday} onChange={(event) => setHours(hours.map((row, i) => i === index ? { ...row, weekday: Number(event.target.value) } : row))}>{days.map((day, i) => <option key={day} value={i + 1}>{day}</option>)}</select></label><Field label="Opens"><input required type="time" className={ui.input} value={interval.opens_at} onChange={(event) => setHours(hours.map((row, i) => i === index ? { ...row, opens_at: event.target.value } : row))} /></Field><Field label="Closes"><input required type="time" className={ui.input} value={interval.closes_at} onChange={(event) => setHours(hours.map((row, i) => i === index ? { ...row, closes_at: event.target.value } : row))} /></Field><button type="button" className="self-end text-sm font-semibold text-red-800 underline" onClick={() => setHours(hours.filter((_, i) => i !== index))}>Remove</button><label className="flex items-center gap-2 text-sm text-stone-700 sm:col-span-4"><input type="checkbox" checked={interval.closes_next_day} onChange={(event) => setHours(hours.map((row, i) => i === index ? { ...row, closes_next_day: event.target.checked } : row))} />Closes next day</label></div>)}<div className="flex flex-wrap gap-2"><button type="button" className={ui.secondary} onClick={() => setHours([...hours, { ...emptyInterval }])}>Add interval</button><button disabled={busy} className={ui.primary}>Save opening hours</button></div></form></section></div></div>
    </>}
    {pendingAction && branch && <ManagementActionDialog key={`${branch.id}-${pendingAction}`} title={`${pendingAction === 'suspend' ? 'Suspend' : 'Reactivate'} ${branch.name}?`} description={pendingAction === 'suspend' ? 'This stops new pickup eligibility at this branch. Include a clear reason for the audit record.' : 'This restores the branch to active status. The restaurant must also be approved for pickup eligibility.'} confirmLabel={pendingAction === 'suspend' ? 'Suspend branch' : 'Reactivate branch'} requiresReason={pendingAction === 'suspend'} destructive={pendingAction === 'suspend'} onConfirm={confirmStatus} onDismiss={() => setPendingAction(null)} />}
  </main>
}
