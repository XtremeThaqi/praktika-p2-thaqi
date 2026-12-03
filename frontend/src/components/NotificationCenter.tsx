import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { customerNotifications, markNotificationRead, notificationUnreadCount, type CustomerNotification } from '../lib/api'
import { formatNotificationTime, notificationHref } from '../lib/customer-display'

export function NotificationCenter({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<CustomerNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [state, setState] = useState<'idle' | 'ready' | 'error'>('idle')
  const wrapper = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const dark = tone === 'dark'

  useEffect(() => {
    notificationUnreadCount().then(setUnreadCount).catch(() => undefined)
  }, [])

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

  const buttonClass = dark
    ? 'inline-flex min-h-11 items-center rounded-sofra px-3 text-sm font-semibold text-sofra-ivory/70 transition-colors duration-200 hover:text-sofra-ivory'
    : 'inline-flex min-h-11 items-center rounded-sofra px-3 text-sm font-semibold text-sofra-ink/75 transition-colors duration-200 hover:text-sofra-burgundy'
  const badgeClass = dark
    ? 'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-sofra bg-sofra-ivory px-1.5 text-[0.65rem] leading-5 tabular-nums text-sofra-teal'
    : 'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-sofra bg-sofra-burgundy px-1.5 text-[0.65rem] leading-5 tabular-nums text-sofra-ivory'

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
      className={buttonClass}
    >
      <span className="sm:hidden">Alerts</span>
      <span className="hidden sm:inline">Notifications</span>
      {unreadCount > 0 && <span aria-label={`${unreadCount} unread notifications`} className={badgeClass}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {open && <section
      id={panelId}
      aria-label="Notifications"
      className="sofra-on-light absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-sofra border border-sofra-line bg-sofra-paper p-3 text-sofra-ink shadow-sofra"
    >
      <div className="flex items-center justify-between gap-3 px-2 py-1">
        <h2 className="font-display text-lg text-sofra-teal">Notifications</h2>
        {state === 'ready' && <span className="text-xs tabular-nums text-sofra-muted">{unreadCount} unread</span>}
      </div>
      {state === 'idle' && <p role="status" className="p-4 text-sm text-sofra-muted">Loading notifications…</p>}
      {state === 'error' && <div role="alert" className="p-4 text-sm text-sofra-burgundy">
        <p>Could not load notifications.</p>
        <button type="button" onClick={() => setState('idle')} className="mt-2 font-semibold underline underline-offset-4">Try again</button>
      </div>}
      {state === 'ready' && items.length === 0 && <p className="p-4 text-sm text-sofra-muted">You have no notifications yet.</p>}
      {state === 'ready' && items.length > 0 && <ul className="mt-2 max-h-[min(24rem,60vh)] space-y-1 overflow-y-auto">
        {items.map((item) => <li key={item.id}>
          <Link
            to={notificationHref(item)}
            onClick={() => { setOpen(false); void read(item) }}
            className={`block rounded-sofra p-3 text-left transition-colors duration-200 ${item.read_at ? 'hover:bg-sofra-ivory' : 'bg-sofra-sand/45 hover:bg-sofra-sand/70'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="font-semibold text-sofra-ink">{item.title}</span>
              {!item.read_at && <span className="mt-0.5 shrink-0 rounded-sofra bg-sofra-burgundy px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-sofra-ivory">Unread</span>}
            </div>
            <p className="mt-1 text-sm leading-5 text-sofra-muted">{item.message}</p>
            <time className="mt-2 block text-xs text-sofra-muted">{formatNotificationTime(item.created_at)}</time>
          </Link>
        </li>)}
      </ul>}
    </section>}
  </div>
}
