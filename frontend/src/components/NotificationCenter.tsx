import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { customerNotifications, markNotificationRead, notificationUnreadCount, type CustomerNotification } from '../lib/api'
import { useAuth } from '../auth/context'
import { onAnyOrderEvent, subscribeToUserNotifications } from '../lib/realtime'

const NOTIFICATION_POLL_MS = 60_000
import { formatNotificationTime, notificationHref } from '../lib/customer-display'
import { buttonStyles } from './ui/buttonStyles'

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function BellIcon({ className }: { className: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={className} {...stroke}><path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 5 2 6.5 2 6.5h-15s2-1.5 2-6.5Z" /><path d="M10.2 19.5a2 2 0 0 0 3.6 0" /></svg>
}

/**
 * Bell with an unread count, opening a panel of the customer's notifications.
 * Data, read-marking and link targets are unchanged from the text version.
 */
export function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<CustomerNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [state, setState] = useState<'idle' | 'ready' | 'error'>('idle')
  const wrapper = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const { user } = useAuth()
  const userId = user?.id ?? null

  useEffect(() => {
    let active = true
    const check = () => {
      notificationUnreadCount().then((count) => { if (active) setUnreadCount(count) }).catch(() => undefined)
      // An open panel shows the new items too.
      setState((current) => (current === 'ready' ? 'idle' : current))
    }
    check()
    // New notifications are pushed on the customer's own channel. As a
    // fallback, re-check when an order this page follows changes (after a
    // short pause, so the saved notification has landed), when the tab comes
    // back, and gently in the background.
    let pending: number | undefined
    const stopEvents = onAnyOrderEvent(() => {
      window.clearTimeout(pending)
      pending = window.setTimeout(check, 1_000)
    })
    // New notifications are pushed on the customer's own channel, on every page.
    const stopNotifications = userId ? subscribeToUserNotifications(userId, check) : () => {}
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') check() }, NOTIFICATION_POLL_MS)
    return () => {
      active = false
      stopEvents()
      stopNotifications()
      window.clearTimeout(pending)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [userId])

  useEffect(() => {
    if (!open || state !== 'idle') return
    customerNotifications().then((result) => {
      setItems(result.items)
      setUnreadCount(result.unreadCount)
      setState('ready')
    }).catch(() => setState('error'))
  }, [open, state])

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  async function read(item: CustomerNotification) {
    if (item.read_at) return
    const updated = await markNotificationRead(item.id)
    setItems((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
    setUnreadCount((count) => Math.max(0, count - 1))
  }

  const badge = unreadCount > 99 ? '99+' : String(unreadCount)

  return <div
    ref={wrapper}
    className="relative"
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return
      event.preventDefault()
      setOpen(false)
      buttonRef.current?.focus()
    }}
  >
    <button
      ref={buttonRef}
      type="button"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={() => { if (state === 'error') setState('idle'); setOpen((current) => !current) }}
      className={`relative inline-flex h-11 w-11 items-center justify-center rounded-sofra border transition-colors duration-200 ${open ? 'border-sofra-teal bg-sofra-teal-soft text-sofra-teal' : 'border-sofra-line-strong text-sofra-teal hover:border-sofra-teal'}`}
    >
      <BellIcon className="h-5 w-5" />
      <span className="sr-only">Notifications{unreadCount > 0 ? `, ${unreadCount} unread` : ''}</span>
      {unreadCount > 0 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sofra-paprika px-1 text-[0.68rem] font-semibold tabular-nums text-sofra-on-paprika ring-2 ring-sofra-ivory">{badge}</span>}
    </button>

    {open && <section
      id={panelId}
      aria-label="Notifications"
      className="sofra-on-light fixed inset-x-3 top-[4.75rem] z-50 overflow-hidden rounded-sofra-lg border border-sofra-line bg-sofra-field text-sofra-ink shadow-sofra-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[24rem]"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-sofra-line px-5 py-4">
        <h2 className="font-display text-xl text-sofra-teal">Notifications</h2>
        {state === 'ready' && unreadCount > 0 && <span className="text-sm font-semibold text-sofra-paprika-text">{unreadCount} new</span>}
      </div>

      {state === 'idle' && <div role="status" className="space-y-1 p-2" aria-label="Loading notifications">
        {[0, 1, 2].map((key) => <div key={key} className="rounded-sofra p-3">
          <div className="h-3.5 w-2/3 rounded bg-sofra-sand motion-safe:animate-pulse" />
          <div className="mt-2.5 h-3 w-full rounded bg-sofra-sand/70 motion-safe:animate-pulse" />
        </div>)}
        <span className="sr-only">Loading notifications...</span>
      </div>}

      {state === 'error' && <div role="alert" className="px-5 py-6 text-sm">
        <p className="font-semibold text-sofra-error">Notifications couldn’t be loaded.</p>
        <p className="mt-1 text-sofra-muted">Check your connection, then try again.</p>
        <button type="button" onClick={() => setState('idle')} className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-3' })}>Try again</button>
      </div>}

      {state === 'ready' && items.length === 0 && <div className="px-6 py-9 text-center">
        <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sofra-sand text-sofra-teal"><BellIcon className="h-6 w-6" /></span>
        <p className="mt-4 font-display text-lg text-sofra-teal">You’re all caught up</p>
        <p className="mx-auto mt-1.5 max-w-[17rem] text-sm leading-6 text-sofra-muted">We’ll let you know here when a restaurant accepts your order and when it’s ready to collect.</p>
      </div>}

      {state === 'ready' && items.length > 0 && <ul className="max-h-[min(26rem,60vh)] divide-y divide-sofra-line overflow-y-auto">
        {items.map((item) => <li key={item.id}>
          <Link
            to={notificationHref(item)}
            onClick={() => { setOpen(false); void read(item) }}
            className={`flex gap-3 px-5 py-3.5 transition-colors duration-200 hover:bg-sofra-ivory ${item.read_at ? '' : 'bg-sofra-teal-soft/50'}`}
          >
            <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read_at ? 'bg-transparent' : 'bg-sofra-paprika'}`} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className={`text-sofra-ink ${item.read_at ? '' : 'font-semibold'}`}>{!item.read_at && <span className="sr-only">New: </span>}{item.title}</span>
                <time dateTime={item.created_at} className="shrink-0 text-xs tabular-nums text-sofra-muted">{formatNotificationTime(item.created_at)}</time>
              </span>
              <span className="mt-0.5 block text-sm leading-5 text-sofra-muted">{item.message}</span>
            </span>
          </Link>
        </li>)}
      </ul>}

      <div className="border-t border-sofra-line bg-sofra-paper px-5 py-3">
        <Link to="/account" onClick={() => setOpen(false)} className="text-sm font-semibold text-sofra-teal underline underline-offset-4 hover:text-sofra-paprika-text">See your orders</Link>
      </div>
    </section>}
  </div>
}
