import { buttonStyles } from './ui/buttonStyles'
import type { ManagedOrder, ManagedOrderItem } from '../lib/order-management'
import { formatInZone } from '../lib/order-workflow'
import { deadlineTimer, pickupLine } from '../lib/staff-display'
import { timerTone, type KitchenStage } from '../lib/staff-sections'

type Props = {
  order: ManagedOrder
  stage: KitchenStage
  timeZone?: string
  serverNow: number
  showStations: boolean
  waiting: boolean
  onStart: () => void
  onItemDone: (item: ManagedOrderItem) => void
  onAllDone: (items: ManagedOrderItem[]) => void
  onPackedReady: () => void
  onChangeTime: () => void
}

const timerStyles = {
  calm: 'bg-sofra-sand/60 text-sofra-ink',
  soon: 'bg-sofra-saffron text-sofra-ink',
  late: 'bg-sofra-error text-white',
  none: 'bg-sofra-sand/60 text-sofra-muted',
} as const

const ticketBorder = { calm: 'border-sofra-line', soon: 'border-sofra-saffron', late: 'border-sofra-error', none: 'border-sofra-line' } as const

export function KitchenTicket({ order, stage, timeZone, serverNow, showStations, waiting, onStart, onItemDone, onAllDone, onPackedReady, onChangeTime }: Props) {
  const timer = deadlineTimer(order.estimated_ready_at_utc, serverNow)
  const tone = timerTone(order.estimated_ready_at_utc, serverNow)
  const titleId = `ticket-${order.id}`
  const othersPending = stage === 'cooking' && order.items.every((item) => item.preparation_status === 'completed')
  const left = order.items.filter((item) => item.preparation_status !== 'completed')
  const readyBy = order.estimated_ready_at_utc ? formatInZone(order.estimated_ready_at_utc, timeZone, serverNow) : null

  return <li className={`rounded-sofra border-2 bg-sofra-paper ${ticketBorder[tone]} ${waiting ? 'opacity-90' : ''}`}>
    <article aria-labelledby={titleId} className="p-3 sm:p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={titleId} className="font-display text-3xl leading-none text-sofra-teal"><span className="sr-only">Order </span>#{order.id}</h3>
          {/* The deadline shows once, as the countdown; the pickup time only when there is no deadline yet. */}
          <p className="mt-1.5 text-sm text-sofra-muted">{order.pickup_mode === 'asap' ? 'As soon as possible' : readyBy ? 'Scheduled pickup' : pickupLine(order.pickup_mode, order.requested_pickup_at_utc, timeZone, serverNow)}</p>
        </div>
        <p title={readyBy ? `Ready by ${readyBy}` : undefined} className={`shrink-0 rounded-sofra-sm px-2.5 py-1.5 text-lg font-bold leading-none tabular-nums ${timerStyles[tone]}`}>
          {tone === 'late' && <span aria-hidden="true">! </span>}{timer.label}{readyBy && <span className="sr-only"> (ready by {readyBy})</span>}
        </p>
      </header>

      <ul className="mt-3 divide-y divide-sofra-line border-y border-sofra-line">
        {order.items.map((item) => {
          const done = item.preparation_status === 'completed'
          return <li key={item.id} className={`flex items-start gap-3 py-3 ${done ? 'opacity-60' : ''}`}>
            <div className="min-w-0 flex-1">
              <p className={`text-xl font-bold leading-snug text-sofra-ink sm:text-2xl ${done ? 'line-through decoration-2' : ''}`}><span className="whitespace-nowrap tabular-nums">{item.quantity} ×</span> {item.product_name_snapshot}</p>
              {item.options.length > 0 && <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Options">
                {item.options.map((option, index) => <li key={index} className="rounded-sofra-sm border border-sofra-teal/30 bg-sofra-teal-soft px-2 py-0.5 text-base font-semibold text-sofra-teal">{option.choice_name_snapshot}</li>)}
              </ul>}
              {item.note && <p className="mt-2 border-l-4 border-sofra-saffron bg-sofra-warning-soft px-3 py-1.5 text-base font-semibold leading-6 text-sofra-ink"><span aria-hidden="true">⚑ </span>Note: {item.note}</p>}
              {showStations && item.station_name_snapshot && <p className="mt-1 text-sm text-sofra-muted">{item.station_name_snapshot}</p>}
            </div>
            {stage !== 'start' && (done
              ? <span className="inline-flex min-h-12 shrink-0 items-center text-base font-semibold text-sofra-success">✓ Done</span>
              : <button type="button" className={buttonStyles({ variant: 'secondary', className: 'min-h-12 shrink-0 px-5 text-base' })} onClick={() => onItemDone(item)}>Done<span className="sr-only"> {item.product_name_snapshot}</span></button>)}
          </li>
        })}
      </ul>

      <div className="mt-3">
        {stage === 'start' && <button type="button" className={buttonStyles({ variant: 'solid', className: 'min-h-14 w-full text-lg' })} onClick={onStart}>Start preparing</button>}
        {stage === 'cooking' && <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base text-sofra-muted"><span className="font-semibold tabular-nums text-sofra-ink">{order.preparation.items_completed} of {order.preparation.items_total}</span> done{othersPending ? ' · waiting for other stations' : ''}</p>
          {left.length > 1 && <button type="button" className={buttonStyles({ variant: 'solid', className: 'min-h-12 px-5 text-base' })} onClick={() => onAllDone(left)}>All done<span className="sr-only"> on order #{order.id}</span></button>}
        </div>}
        {stage === 'pack' && <button type="button" className={buttonStyles({ variant: 'primary', className: 'min-h-14 w-full text-lg' })} onClick={onPackedReady}>Packed &amp; ready</button>}
        {(order.status === 'accepted' || order.status === 'preparing') && <button type="button" className={buttonStyles({ variant: 'text', size: 'sm', className: 'mt-2 min-h-11 px-0' })} onClick={onChangeTime}>Change ready time<span className="sr-only"> for order #{order.id}</span></button>}
      </div>
    </article>
  </li>
}
