import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { ManagementActionDialog } from '../components/ManagementActionDialog'
import { UndoToast } from '../components/UndoToast'
import { DEMO_READ_ONLY_ID, DemoReadOnlyNotice } from '../components/DemoReadOnlyNotice'
import { Feedback, Field } from '../components/ManagementUI'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader, SectionHeader } from '../components/ui/PageHeader'
import { StaffNav } from '../components/ui/StaffNav'
import { StatusBadge } from '../components/ui/StatusBadge'
import { ApiError } from '../lib/api'
import { applyPending, deferredFailureMessage } from '../lib/deferred-actions'
import { isDemoSite } from '../lib/demo'
import { management, type Branch } from '../lib/management'
import { errorMessage, ui } from '../lib/management-ui'
import { menu, type Station } from '../lib/menu'
import { assignableRoles, canEditMember, roleLabel, rosterSummary, sortRoster, staffEmailError, type StaffMember, type StaffRole } from '../lib/staff-roster'
import { useDeferredActions } from '../lib/use-deferred-actions'
import { pageTitle, useDocumentTitle } from '../lib/document-title'

type Draft = { role: StaffRole; station_id: number | null }

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)

function StationSelect({ stations, value, onChange, disabled }: { stations: Station[]; value: number | null; onChange: (value: number | null) => void; disabled?: boolean }) {
  return <select className={ui.input} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
    <option value="">Any station</option>
    {stations.map((station) => <option key={station.id} value={station.id}>{station.name}{station.is_active ? '' : ' (inactive)'}</option>)}
  </select>
}

function MemberRow({ member, editable, isSelf, roles, stations, busy, onSave, onToggle }: {
  member: StaffMember
  editable: boolean
  isSelf: boolean
  roles: StaffRole[]
  stations: Station[]
  busy: boolean
  onSave: (draft: Draft) => Promise<void>
  onToggle: () => void
}) {
  const [draft, setDraft] = useState<Draft>({ role: member.role, station_id: member.station_id })
  const dirty = draft.role !== member.role || (draft.role === 'kitchen' && draft.station_id !== member.station_id)
  const roleChoices = roles.includes(member.role) ? roles : [member.role, ...roles]

  return <li className={`${ui.card} ${member.is_active ? '' : 'border-dashed'}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="break-words font-display text-lg leading-snug text-sofra-teal">{member.user.name}{isSelf && <span className="ml-2 align-middle font-sans text-xs font-semibold text-sofra-muted">(you)</span>}</p>
        <p className="break-all text-sm text-sofra-muted">{member.user.email}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="info">{roleLabel(member.role)}</StatusBadge>
        {member.role === 'kitchen' && member.station && <StatusBadge>{member.station.name}</StatusBadge>}
        <StatusBadge tone={member.is_active ? 'success' : 'neutral'}>{member.is_active ? 'Active' : 'Inactive'}</StatusBadge>
      </div>
    </div>

    {editable && <form
      className="mt-4 grid gap-4 border-t border-sofra-line pt-4 sm:grid-cols-2 sm:items-start"
      aria-label={`Change access for ${member.user.name}`}
      onSubmit={(event) => { event.preventDefault(); if (dirty) void onSave(draft) }}
    >
      <Field label="Role">
        <select className={ui.input} value={draft.role} disabled={busy} onChange={(event) => setDraft({ role: event.target.value as StaffRole, station_id: event.target.value === 'kitchen' ? draft.station_id : null })}>
          {roleChoices.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
        </select>
      </Field>
      {draft.role === 'kitchen' ? <Field label="Station">
        <StationSelect stations={stations} value={draft.station_id} disabled={busy} onChange={(station_id) => setDraft({ ...draft, station_id })} />
      </Field> : <span aria-hidden="true" className="hidden sm:block" />}
      <div className="flex flex-wrap justify-end gap-3 sm:col-span-2">
        <button className={ui.secondary} disabled={busy || !dirty}>Save changes</button>
        <button type="button" className={member.is_active ? ui.danger : ui.secondary} disabled={busy} onClick={onToggle}>{member.is_active ? 'Turn off access' : 'Turn access back on'}</button>
      </div>
    </form>}
    {!editable && <p className="mt-3 text-xs leading-5 text-sofra-muted">
      {isSelf ? 'You cannot change your own access.' : 'Only a platform administrator can change a manager.'}
    </p>}
  </li>
}

export function BranchStaffPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { user } = useAuth()
  const isAdmin = Boolean(user?.is_platform_admin)
  const canManage = Boolean(user && (isAdmin || user.memberships.some((membership) => membership.branch_id === id && membership.role === 'manager')))
  const [branch, setBranch] = useState<Branch | null>(null)
  const [members, setMembers] = useState<StaffMember[]>([])
  const [stations, setStations] = useState<Station[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [role, setRole] = useState<StaffRole>('kitchen')
  const [stationId, setStationId] = useState<number | null>(null)
  const [toggling, setToggling] = useState<StaffMember | null>(null)
  const requestId = useRef(0)
  const emailRef = useRef<HTMLInputElement>(null)
  useDocumentTitle(pageTitle('Staff', branch?.name))

  useEffect(() => {
    if (!Number.isInteger(id) || id < 1 || !canManage) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const request = ++requestId.current
      setLoading(true)
      setError('')
      setBranch(null)
      setMembers([])
      void (async () => {
        try {
          const [branchData, staff, stationList] = await Promise.all([
            management.branch(id),
            management.staff(id),
            menu.all<Station>(id, 'stations').catch(() => [] as Station[]),
          ])
          if (!active || request !== requestId.current) return
          setBranch(branchData)
          setMembers(staff)
          setStations(stationList)
        } catch (cause) {
          if (active && request === requestId.current) setError(errorMessage(cause))
        } finally {
          if (active && request === requestId.current) setLoading(false)
        }
      })()
    })
    return () => { active = false }
  }, [canManage, id, reloadKey])

  async function refresh() {
    setMembers(await management.staff(id))
  }

  async function addStaff(event: FormEvent) {
    event.preventDefault()
    const problem = staffEmailError(email)
    setEmailError(problem)
    setSuccess('')
    setError('')
    if (problem) { emailRef.current?.focus(); return }
    setBusy(true)
    try {
      await management.addStaff(id, { email: email.trim(), role, station_id: role === 'kitchen' ? stationId : null })
      await refresh()
      setSuccess(`${email.trim()} now has ${roleLabel(role).toLowerCase()} access to this branch.`)
      setEmail('')
      setStationId(null)
    } catch (cause) {
      if (cause instanceof ApiError && cause.fields.email) {
        setEmailError(cause.fields.email.join(' '))
        emailRef.current?.focus()
      } else {
        setError(errorMessage(cause))
      }
    } finally {
      setBusy(false)
    }
  }

  async function save(member: StaffMember, draft: Draft) {
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const body: { role?: StaffRole; station_id?: number | null } = {}
      if (draft.role !== member.role) body.role = draft.role
      if (draft.role === 'kitchen') body.station_id = draft.station_id
      await management.updateStaff(id, member.id, body)
      await refresh()
      setSuccess(`Saved ${member.user.name}'s access.`)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  // Turning access back on is easy to take back, so it needs no dialog: it waits five seconds with Undo.
  const { pending: pendingAccess, schedule, undo } = useDeferredActions(async (step, cause) => {
    if (cause) {
      setSuccess('')
      setError(deferredFailureMessage(step.verb, cause, 'Their access'))
    }
    await refresh()
  })

  function turnBackOn(member: StaffMember) {
    setSuccess('')
    setError('')
    schedule<StaffMember>({
      key: String(member.id),
      group: 'access',
      label: `${member.user.name} can open this branch again`,
      verb: `turn ${member.user.name}'s access back on`,
      apply: (current) => ({ ...current, is_active: true }),
      send: ({ keepalive }) => management.updateStaff(id, member.id, { is_active: true }, { keepalive }),
    })
  }

  async function toggle(member: StaffMember) {
    await management.updateStaff(id, member.id, { is_active: !member.is_active })
    await refresh()
    setToggling(null)
    setSuccess(member.is_active ? `${member.user.name} can no longer open this branch.` : `${member.user.name} can open this branch again.`)
  }

  if (!Number.isInteger(id) || id < 1) {
    return <main className="sofra-container flex-1 py-14"><PageHeader eyebrow="Manager workspace" title="Invalid branch address" description="Choose a branch from your account to manage its staff." /></main>
  }
  if (!canManage) {
    return <main className="sofra-container flex-1 py-14"><EmptyState as="h1" eyebrow="Restricted workspace" title="You do not have manager access to this branch." description="Ask the restaurant administrator to grant manager access, or return to your account to choose another branch." action={<Link to="/account" className={ui.secondary}>Back to account</Link>} /></main>
  }

  const roles = assignableRoles(isAdmin)
  const roster = sortRoster(applyPending(members, pendingAccess))
  const navItems = [
    { label: 'Overview', to: `/manage/branches/${id}/overview` },
    { label: 'Branch', to: `/manage/branches/${id}` },
    { label: 'Orders', to: `/manage/branches/${id}/orders` },
    { label: 'Menu', to: `/manage/branches/${id}/menu` },
    { label: 'Staff', to: `/manage/branches/${id}/staff`, active: true },
    { label: 'Reports', to: `/manage/branches/${id}/reports` },
    { label: 'Account', to: '/account' },
  ]

  return <main className="sofra-container flex-1 py-8 sm:py-12">
    <StaffNav items={navItems} label="Branch workspace" />

    <div className="mt-7">
      <PageHeader
        eyebrow={branch?.restaurant.name ?? 'Sofra management'}
        title={branch ? `Staff · ${branch.name}` : 'Staff'}
        description="Give people who already have a Sofra account access to this branch, choose what they work on, and turn access off when they leave."
        meta={!loading && !error ? <span>{rosterSummary(members)}</span> : undefined}
      />
    </div>

    {demoSite && <DemoReadOnlyNotice>Everyone shares this demo, so nobody can be added to the branch or have their access changed here.</DemoReadOnlyNotice>}

    <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0">
    <form className={`${ui.card} mt-6`} onSubmit={(event) => void addStaff(event)} noValidate aria-labelledby="add-staff-title">
      <SectionHeader id="add-staff-title" title="Add someone" description="They sign in with their own account. Every change is recorded in the audit log." />
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-start">
        <Field label="Email" hint="The address they registered with." error={emailError}>
          <input ref={emailRef} required type="email" autoComplete="off" className={ui.input} value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); if (emailError) setEmailError('') }} />
        </Field>
        <Field label="Role">
          <select className={ui.input} value={role} disabled={busy} onChange={(event) => setRole(event.target.value as StaffRole)}>
            {roles.map((option) => <option key={option} value={option}>{roleLabel(option)}</option>)}
          </select>
        </Field>
        {role === 'kitchen' ? <Field label="Station" hint="Optional.">
          <StationSelect stations={stations} value={stationId} disabled={busy} onChange={setStationId} />
        </Field> : <span aria-hidden="true" className="hidden lg:block" />}
        <button className={`${ui.primary} sm:col-span-2 sm:justify-self-start lg:col-span-1 lg:mt-7`} disabled={busy}>{busy ? 'Saving…' : 'Add to branch'}</button>
      </div>
    </form>
    </fieldset>

    <div className="mt-6 space-y-2"><Feedback error={error} success={success} /></div>

    {loading && <p role="status" className="mt-10 text-sm text-sofra-muted">Loading staff…</p>}
    {!loading && error && !branch && <EmptyState className="mt-8" eyebrow="Staff unavailable" title="The staff list could not be loaded." description={error} action={<button type="button" className={ui.secondary} onClick={() => setReloadKey((value) => value + 1)}>Try again</button>} />}

    {!loading && branch && <fieldset disabled={demoSite} aria-describedby={demoSite ? DEMO_READ_ONLY_ID : undefined} className="min-w-0"><section className="mt-8" aria-labelledby="staff-list-title">
      <SectionHeader id="staff-list-title" title="People with access" />
      {roster.length === 0
        ? <p className="mt-4 text-sm text-sofra-muted">No one has access to this branch yet.</p>
        : <ul className="mt-4 grid gap-4 lg:grid-cols-2">
          {roster.map((member) => <MemberRow
            key={`${member.id}-${member.role}-${member.station_id ?? 0}-${member.is_active}`}
            member={member}
            isSelf={member.user.id === user?.id}
            editable={canEditMember(member, { id: user?.id ?? 0, isAdmin })}
            roles={roles}
            stations={stations}
            busy={busy}
            onSave={(draft) => save(member, draft)}
            onToggle={() => { if (!member.is_active) { turnBackOn(member); return } setSuccess(''); setError(''); setToggling(member) }}
          />)}
        </ul>}
    </section></fieldset>}

    {toggling && <ManagementActionDialog
      title={toggling.is_active ? `Turn off ${toggling.user.name}'s access?` : `Turn ${toggling.user.name}'s access back on?`}
      description={toggling.is_active
        ? 'They will no longer see this branch or its orders. Their account and past work stay as they are, and you can turn access back on later.'
        : `They will be able to open this branch again as ${roleLabel(toggling.role).toLowerCase()}.`}
      confirmLabel={toggling.is_active ? 'Turn off access' : 'Turn access back on'}
      requiresReason={false}
      destructive={toggling.is_active}
      onConfirm={() => toggle(toggling)}
      onDismiss={() => setToggling(null)}
    />}
    <UndoToast pending={pendingAccess} onUndo={undo} />
  </main>
}
