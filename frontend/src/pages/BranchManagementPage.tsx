import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Feedback, Field } from '../components/ManagementUI'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { DEMO_READ_ONLY_ID, DemoReadOnlyNotice } from '../components/DemoReadOnlyNotice'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { restaurantStatusTone, statusLabel } from '../lib/status-tone'
import { errorMessage, ui } from '../lib/management-ui'
import { management, type Branch, type Interval, type PickupSettings } from '../lib/management'
import { weekdayLabel } from '../lib/restaurant-hours'
import { addShift, intervalsFor, isAllDay, replaceDay, setAllDay, setOpen, WEEKDAYS, withTimes } from '../lib/weekly-hours'
import { demoSite } from '../lib/demo'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

type Section = 'profile' | 'settings' | 'hours'
type SaveResult = { section: Section; ok: boolean; message: string }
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
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null)
  const [savingSection, setSavingSection] = useState<Section | null>(null)
  const saveResultRef = useRef<HTMLParagraphElement>(null)
  const loadRequest = useRef(0)
  useDocumentTitle(pageTitle('Branch settings', branch?.name))

  // After a save, take keyboard and screen reader users to its result.
  useEffect(() => { if (saveResult) saveResultRef.current?.focus() }, [saveResult])

  function startSave(section: Section) {
    setBusy(true); setSavingSection(section); setError(''); setSuccess(''); setSaveResult(null)
  }
  function finishSave() { setBusy(false); setSavingSection(null) }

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
    startSave('profile')
    const body = { ...profile, address_line_2: profile.address_line_2 || null, postal_code: profile.postal_code || null, contact_email: profile.contact_email || null, contact_phone: profile.contact_phone || null, latitude: profile.latitude === '' ? null : Number(profile.latitude), longitude: profile.longitude === '' ? null : Number(profile.longitude), pickup_instructions: profile.pickup_instructions || null }
    try { const updated = await management.updateBranch(id, body); if (request === loadRequest.current) { setBranch(updated); setSaveResult({ section: 'profile', ok: true, message: 'Branch profile saved.' }) } }
    catch (cause) { if (request === loadRequest.current) setSaveResult({ section: 'profile', ok: false, message: errorMessage(cause) }) }
    finally { if (request === loadRequest.current) finishSave() }
  }

  async function saveHours(event: FormEvent) {
    event.preventDefault()
    const request = loadRequest.current
    startSave('hours')
    try { const updated = await management.saveHours(id, hours); if (request === loadRequest.current) { setHours(updated); setSaveResult({ section: 'hours', ok: true, message: 'Weekly opening hours saved.' }) } }
    catch (cause) { if (request === loadRequest.current) setSaveResult({ section: 'hours', ok: false, message: errorMessage(cause) }) }
    finally { if (request === loadRequest.current) finishSave() }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault(); if (!settings) return
    const request = loadRequest.current
    startSave('settings')
    try { const updated = await management.saveSettings(id, settings); if (request === loadRequest.current) { setSettings(updated); setSaveResult({ section: 'settings', ok: true, message: 'Pickup settings saved.' }) } }
    catch (cause) { if (request === loadRequest.current) setSaveResult({ section: 'settings', ok: false, message: errorMessage(cause) }) }
    finally { if (request === loadRequest.current) finishSave() }
  }

  async function confirmStatus(reason?: string) {
    if (!pendingAction) return
    const request = loadRequest.current
    const updated = await management.branchAction(id, pendingAction, reason)
    if (request === loadRequest.current) {
      setBranch(updated)
      setSaveResult(null)
      setSuccess(`Branch ${pendingAction === 'suspend' ? 'suspended' : 'reactivated'}.`)
    }
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Manager workspace" title="Invalid branch address" description="Choose a branch from your account to open its settings." /></main>
  }

  function sectionStatus(section: Section, className = '') {
    if (savingSection === section) return <p role="status" className={`text-sm text-sofra-muted ${className}`}>Saving…</p>
    if (saveResult?.section !== section) return null
    return <p ref={saveResultRef} tabIndex={-1} className={`min-w-0 border-l-2 px-3 py-2 text-sm leading-6 ${saveResult.ok ? 'border-sofra-success bg-sofra-success-soft text-sofra-success' : 'border-sofra-error bg-sofra-error-soft text-sofra-error'} ${className}`}>{saveResult.message}</p>
  }

  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview` },
    { label: 'Branch', to: `/manage/branches/${id}`, active: true },
    { label: 'Orders', to: `/manage/branches/${id}/orders` },
    { label: 'Menu', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', to: `/manage/branches/${id}/staff` },
    { label: 'Reports', to: `/manage/branches/${id}/reports` },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Branch workspace" trailing={<Link to={user?.is_platform_admin ? '/admin/restaurants' : '/account'} className="inline-flex min-h-11 items-center text-sm font-semibold text-sofra-muted transition-colors duration-200 hover:text-sofra-burgundy">← {user?.is_platform_admin ? 'Restaurants' : 'Account'}</Link>} />

    {loading
      ? <p role="status" className="mt-10 text-sm text-sofra-muted">Loading branch management…</p>
      : !branch || !profile || !settings
        ? <EmptyState className="mt-8" eyebrow="Branch unavailable" title="This branch could not be opened." description={error || 'The branch profile could not be loaded.'} action={<button className={ui.secondary} onClick={() => void load()}>Retry</button>} />
        : <>
          <div className="mt-7">
            <PageHeader
              eyebrow={branch.restaurant.name}
              title={branch.name}
              description="Address, pickup and hours."
              meta={<><span>{branch.city}</span><span aria-hidden="true">·</span><StatusBadge tone={restaurantStatusTone(branch.status)}>{statusLabel(branch.status)}</StatusBadge><span aria-hidden="true">·</span><span>{branch.timezone}</span></>}
              actions={user?.is_platform_admin && !demoSite && <button disabled={busy} className={branch.status === 'active' ? ui.danger : ui.primary} onClick={() => setPendingAction(branch.status === 'active' ? 'suspend' : 'reactivate')}>{branch.status === 'active' ? 'Suspend branch' : 'Reactivate branch'}</button>}
            />
          </div>
          {demoSite && <DemoReadOnlyNotice>Everyone shares this demo, so branch details, pickup settings and opening hours can be looked at but not changed.</DemoReadOnlyNotice>}
          <div className="mt-5 space-y-2"><Feedback error={error} success={success} /></div>

          <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0">
          <div className="mt-6 grid items-start gap-5 lg:grid-cols-2">
            <section className={ui.card}>
              <SectionHeader title="Branch profile" description="Contact details and pickup location." />
              <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveProfile(event)}>
                {([['name', 'Name'], ['address_line_1', 'Street address'], ['address_line_2', 'Address line 2'], ['city', 'City'], ['postal_code', 'Postal code'], ['contact_phone', 'Phone'], ['contact_email', 'Email']] as const).map(([key, label]) => <Field key={key} label={label}><input className={ui.input} type={key === 'contact_email' ? 'email' : 'text'} required={['name', 'address_line_1', 'city'].includes(key)} value={profile[key]} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} /></Field>)}
                <details className="sm:col-span-2">
                  <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-sofra-teal">Advanced</summary>
                  {/* Rarely changed; the server still checks them, so they are not required here where they may be hidden. */}
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    {([['slug', 'Web address name'], ['latitude', 'Latitude'], ['longitude', 'Longitude'], ['timezone', 'Time zone']] as const).map(([key, label]) => <Field key={key} label={label}><input className={ui.input} type={key === 'latitude' || key === 'longitude' ? 'number' : 'text'} step={key === 'latitude' || key === 'longitude' ? 'any' : undefined} value={profile[key]} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} /></Field>)}
                  </div>
                </details>
                <div className="sm:col-span-2"><Field label="Pickup instructions"><textarea rows={3} className={ui.input} value={profile.pickup_instructions} onChange={(event) => setProfile({ ...profile, pickup_instructions: event.target.value })} /></Field></div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-sofra-line pt-4 sm:col-span-2"><button disabled={busy} className={ui.primary}>Save branch profile</button>{sectionStatus('profile')}</div>
              </form>
            </section>

            <div className="space-y-5">
              <section className={ui.card}>
                <SectionHeader title="Pickup settings" description="How many orders you can take per time slot." />
                <form onSubmit={(event) => void saveSettings(event)} className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="flex min-h-11 items-center gap-3 border border-sofra-line bg-sofra-sand/25 px-3.5 text-sm font-semibold text-sofra-ink sm:col-span-2">
                    <input type="checkbox" checked={settings.pickup_enabled} onChange={(event) => setSettings({ ...settings, pickup_enabled: event.target.checked })} />
                    Accept new pickup orders
                  </label>
                  {([['max_pickup_orders_per_slot', 'Maximum orders per slot', 1, 100], ['advance_booking_days', 'Booking window (days)', 1, 30], ['default_prep_minutes', 'Default preparation (minutes)', 1, 240]] as const).map(([key, label, min, max]) => <Field key={key} label={label}><input required type="number" min={min} max={max} className={ui.input} value={settings[key]} onChange={(event) => setSettings({ ...settings, [key]: Number(event.target.value) })} /></Field>)}
                  <Field label="Slot interval"><select className={ui.input} value={settings.slot_interval_minutes} onChange={(event) => setSettings({ ...settings, slot_interval_minutes: Number(event.target.value) })}>{[5, 10, 15, 20, 30, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></Field>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-sofra-line pt-4 sm:col-span-2"><button disabled={busy} className={ui.primary}>Save pickup settings</button>{sectionStatus('settings')}</div>
                </form>
              </section>

              <section className={ui.card}>
                <SectionHeader title="Opening hours" description="Untick a day to close it." />
                <form onSubmit={(event) => void saveHours(event)} className="mt-3">
                  {WEEKDAYS.map((weekday) => {
                    const day = intervalsFor(hours, weekday)
                    const name = weekdayLabel(weekday)
                    const wholeDay = isAllDay(day)
                    return <div key={weekday} role="group" aria-label={name} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-sofra-line py-2">
                      <p className="w-24 text-sm font-semibold text-sofra-ink">{name}</p>
                      <label className="flex min-h-11 items-center gap-2 text-sm text-sofra-muted"><input type="checkbox" checked={day.length > 0} onChange={(event) => setHours(setOpen(hours, weekday, event.target.checked))} />Open</label>
                      {day.length > 0 && <label className="flex min-h-11 items-center gap-2 text-sm text-sofra-muted"><input type="checkbox" checked={wholeDay} onChange={(event) => setHours(setAllDay(hours, weekday, event.target.checked))} />Open 24 hours</label>}
                      {day.length > 0 && !wholeDay && <div className="basis-full space-y-2 pb-1 sm:pl-28">
                        {day.map((interval, index) => <div key={index} className="flex flex-wrap items-center gap-2">
                          <input required type="time" aria-label={`${name} opens`} className={`${ui.input} mt-0 w-32`} value={interval.opens_at} onChange={(event) => setHours(replaceDay(hours, weekday, day.map((row, i) => i === index ? withTimes(row, event.target.value, row.closes_at) : row)))} />
                          <span aria-hidden="true" className="text-sofra-muted">–</span>
                          <input required type="time" aria-label={`${name} closes`} className={`${ui.input} mt-0 w-32`} value={interval.closes_at} onChange={(event) => setHours(replaceDay(hours, weekday, day.map((row, i) => i === index ? withTimes(row, row.opens_at, event.target.value) : row)))} />
                          {interval.closes_next_day && <span className="text-xs text-sofra-muted">next day</span>}
                          {day.length > 1 && <button type="button" className="inline-flex min-h-11 items-center px-1 text-xs font-semibold text-sofra-error underline underline-offset-4 hover:text-sofra-error/80" onClick={() => setHours(replaceDay(hours, weekday, day.filter((_, i) => i !== index)))}>Remove<span className="sr-only"> {name} {interval.opens_at}–{interval.closes_at}</span></button>}
                        </div>)}
                        {day.length < 2 && <button type="button" className="inline-flex min-h-9 items-center text-xs font-semibold text-sofra-teal underline underline-offset-4" onClick={() => setHours(addShift(hours, weekday))}>Add a second shift<span className="sr-only"> on {name}</span></button>}
                      </div>}
                    </div>
                  })}
                  <div className="flex flex-wrap items-center gap-2 pt-4">
                    <button disabled={busy} className={ui.primary}>Save opening hours</button>
                    {sectionStatus('hours', 'basis-full')}
                  </div>
                </form>
              </section>
            </div>
          </div>
          </fieldset>
        </>}

    {pendingAction && branch && <ManagementActionDialog key={`${branch.id}-${pendingAction}`} title={`${pendingAction === 'suspend' ? 'Suspend' : 'Reactivate'} ${branch.name}?`} description={pendingAction === 'suspend' ? 'This stops new pickup eligibility at this branch. Include a clear reason for the audit record.' : 'This restores the branch to active status. The restaurant must also be approved for pickup eligibility.'} confirmLabel={pendingAction === 'suspend' ? 'Suspend branch' : 'Reactivate branch'} requiresReason={pendingAction === 'suspend'} destructive={pendingAction === 'suspend'} onConfirm={confirmStatus} onDismiss={() => setPendingAction(null)} />}
  </main>
}
