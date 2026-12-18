import { useId, type ReactNode } from 'react'
import { buttonStyles } from './ui/buttonStyles'
import { StatusBadge } from './ui/StatusBadge'
import type { ManagedOrder } from '../lib/order-management'
import { formatInZone, statusLabel } from '../lib/order-workflow'
import { closedWithoutPickup, deadlineTimer, itemPreparationLabel, pickupLine } from '../lib/staff-display'
import { firstName, timerTone, waitingLabel, type ManagerSection } from '../lib/staff-sections'
import { euro } from '../lib/public-menu'

type Props = {
  order: ManagedOrder
  section: ManagerSection
  timeZone?: string
  serverNow: number
  expanded: boolean
  onToggle: () => void
  /** Arrived live a moment ago: pulses briefly. */
  arrived: boolean
  /** New and waiting longer than three minutes: orange. */
  overdue: boolean
  /** A step for this order is waiting in the undo window or being sent. */
  busy: boolean
  /** "12:40": the ready time a one-tap accept would set. */
  suggestedReadyLabel: string
  onAccept: () => void
  onOtherTime: () => void
  onReject: () => void
  onCancel: () => void
  onChangeTime: () => void
}

const smallOutline = buttonStyles({ variant: 'dangerSecondary', size: 'sm', className: 'min-h-11 px-3' })
const smallSecondary = buttonStyles({ variant: 'secondary', size: 'sm', className: 'min-h-11 px-3' })
const toneText = { calm: 'text-sofra-muted', soon: 'font-semibold text-sofra-warning', late: 'font-semibold text-sofra-error', none: 'text-sofra-muted' } as const

/**
 * One order on the manager screen: a two-line summary with its main action on
 * the right; tapping the summary opens items, notes and the customer's full name.
 */
export function ManagerOrderCard(props: Props) {
  const { order, section, timeZone, serverNow, expanded, onToggle, arrived, overdue, busy, suggestedReadyLabel } = props
  const detailsId = useId()
  const closed = closedWithoutPickup(order.status)
  const paid = order.payment?.status === 'paid'
  const items = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const timer = deadlineTimer(order.estimated_ready_at_utc, serverNow)
  const tone = timerTone(order.estimated_ready_at_utc, serverNow)
  const readyBy = order.estimated_ready_at_utc ? formatInZone(order.estimated_ready_at_utc, timeZone, serverNow) : null

  const accent = overdue
    ? 'border-l-sofra-saffron bg-sofra-warning-soft'
    : section === 'new' ? 'border-l-sofra-paprika'
      : section === 'progress' ? (tone === 'late' ? 'border-l-sofra-error' : 'border-l-sofra-teal')
        : section === 'ready' ? 'border-l-sofra-success' : 'border-l-sofra-line'

  let when: ReactNode
  if (section === 'new') {
    when = <><span>{pickupLine(order.pickup_mode, order.requested_pickup_at_utc, timeZone, serverNow)}</span><span className={overdue ? 'font-semibold text-sofra-warning' : 'text-sofra-muted'}> · waiting {waitingLabel(order.created_at, serverNow)}</span></>
  } else if (section === 'progress') {
    when = <><span>Ready by {readyBy ?? 'not set'}</span>{readyBy && <span className={toneText[tone]}> · {timer.label}</span>}</>
  } else if (section === 'ready') {
    when = <span>Ready · {pickupLine(order.pickup_mode, order.requested_pickup_at_utc, timeZone, serverNow)}</span>
  } else {
    when = <span>{statusLabel(order.status)}</span>
  }

  return <li className={`${arrived ? 'sofra-arrival ' : ''}rounded-sofra border border-l-4 border-sofra-line bg-sofra-paper ${accent} ${busy ? 'opacity-80' : ''}`}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:flex-nowrap sm:px-4">
      <button type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={onToggle} className={`group flex min-h-11 min-w-0 flex-1 ${section === 'new' ? 'basis-60' : 'basis-0'} items-start gap-2 rounded-sofra-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sofra-teal`}>
        <svg aria-hidden="true" viewBox="0 0 16 16" className={`mt-1.5 size-4 shrink-0 text-sofra-muted transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-display text-xl leading-tight text-sofra-teal"><span className="sr-only">Order </span>#{order.id}</span>
            {section === 'new' && <span className="rounded-sofra-sm bg-sofra-paprika px-1.5 py-0.5 text-[0.7rem] font-bold uppercase leading-none tracking-wider text-sofra-on-paprika">New</span>}
            {section === 'progress' && <StatusBadge tone="info">{statusLabel(order.status)}</StatusBadge>}
            <span className="truncate font-semibold text-sofra-ink">{firstName(order.customer?.name)}</span>
          </span>
          <span className="mt-1 block text-sm leading-6 text-sofra-ink">
            {when}
            <span className="text-sofra-muted"> · {items}&nbsp;{items === 1 ? 'item' : 'items'} · <span className="whitespace-nowrap tabular-nums">{euro(order.total_cents)}</span></span>
            {!closed && <> <StatusBadge tone={paid ? 'success' : 'warning'} className="align-[1px]">{paid ? 'Paid' : 'Unpaid'}</StatusBadge></>}
          </span>
        </span>
      </button>

      <div className={`flex shrink-0 items-start gap-2 ${section === 'new' ? 'w-full sm:w-auto' : 'w-auto'}`}>
        {section === 'new' && <>
          <div className="flex flex-1 flex-col items-stretch sm:flex-none sm:items-end">
            <button type="button" disabled={busy} className={buttonStyles({ variant: 'primary', size: 'md', className: 'min-h-12 w-full whitespace-nowrap px-4 sm:w-auto' })} onClick={props.onAccept}>Accept · ready {suggestedReadyLabel}</button>
            <button type="button" disabled={busy} className="inline-flex min-h-9 items-center self-center text-xs font-semibold text-sofra-teal underline underline-offset-4 hover:text-sofra-paprika-text disabled:opacity-50 sm:self-end" onClick={props.onOtherTime}>Other time…</button>
          </div>
          <button type="button" disabled={busy} className={smallOutline} onClick={props.onReject}>Reject</button>
        </>}
        {(section === 'progress' || section === 'ready') && <button type="button" disabled={busy} className={smallOutline} onClick={props.onCancel}>Cancel</button>}
      </div>
    </div>

    <div id={detailsId} hidden={!expanded} className="border-t border-sofra-line px-3 pb-4 pt-3 sm:px-4">
      {expanded && <>
        <ul className="divide-y divide-sofra-line/70">
          {order.items.map((item) => <li key={item.id} className="py-2.5">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold"><span className="tabular-nums">{item.quantity} ×</span> {item.product_name_snapshot}</p>
              <span className="shrink-0 text-sm tabular-nums text-sofra-muted">{euro(item.line_total_cents)}</span>
            </div>
            {item.options.length > 0 && <ul className="mt-1 flex flex-wrap gap-1.5">{item.options.map((option, index) => <li key={index} className="rounded-sofra-sm border border-sofra-teal/25 bg-sofra-teal-soft px-2 py-0.5 text-sm text-sofra-teal">{option.choice_name_snapshot}</li>)}</ul>}
            {item.note && <p className="mt-1.5 border-l-4 border-sofra-saffron bg-sofra-warning-soft px-2.5 py-1 text-sm leading-5 text-sofra-ink"><span className="font-semibold">Note:</span> {item.note}</p>}
            <p className="mt-1 text-xs text-sofra-muted">{item.station_name_snapshot ?? 'No station'} · {itemPreparationLabel(order.status, item.preparation_status)}{item.completed_by ? ` · by ${item.completed_by.name}` : ''}</p>
          </li>)}
        </ul>

        <dl className="mt-3 grid gap-x-6 gap-y-2 border-t border-sofra-line pt-3 text-sm sm:grid-cols-2">
          <div><dt className="font-semibold text-sofra-muted">Customer</dt><dd>{order.customer?.name ?? 'Customer'}</dd></div>
          <div><dt className="font-semibold text-sofra-muted">Placed</dt><dd className="tabular-nums">{formatInZone(order.created_at, timeZone, serverNow)}</dd></div>
          <div><dt className="font-semibold text-sofra-muted">Pickup</dt><dd>{pickupLine(order.pickup_mode, order.requested_pickup_at_utc, timeZone, serverNow)}</dd></div>
          {!closed && <div><dt className="font-semibold text-sofra-muted">Ready by</dt><dd className="tabular-nums">{readyBy ?? 'Set when you accept'}</dd></div>}
        </dl>

        {section === 'progress' && <button type="button" disabled={busy} className={`${smallSecondary} mt-3`} onClick={props.onChangeTime}>Change ready time</button>}

        {(order.status_history.length > 0 || order.ready_time_history.length > 0) && <details className="mt-3 text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-sofra-muted hover:text-sofra-burgundy">History</summary>
          <ol className="mt-1 space-y-1.5">
            {order.status_history.map((entry) => <li key={`status-${entry.version}`} className="border-l-2 border-sofra-line bg-sofra-sand/25 px-3 py-1.5"><p className="font-semibold">{entry.from_status ? `${statusLabel(entry.from_status)} → ` : ''}{statusLabel(entry.to_status)}</p><p className="text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, timeZone, serverNow)} · {entry.changed_by?.name ?? 'System'}{entry.reason ? ` · ${entry.reason}` : ''}</p></li>)}
            {order.ready_time_history.map((entry, index) => <li key={`ready-${index}`} className="border-l-2 border-sofra-warning bg-sofra-warning-soft px-3 py-1.5"><p className="font-semibold">Ready time {formatInZone(entry.previous_ready_at_utc, timeZone, serverNow)} → {formatInZone(entry.new_ready_at_utc, timeZone, serverNow)}</p><p className="text-xs leading-5 text-sofra-muted">{formatInZone(entry.changed_at_utc, timeZone, serverNow)} · {entry.changed_by?.name ?? 'System'} · {entry.reason}</p></li>)}
          </ol>
        </details>}
      </>}
    </div>
  </li>
}
