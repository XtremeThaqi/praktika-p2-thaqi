import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { customerNotifications, markNotificationRead, notificationUnreadCount, type CustomerNotification } from '../lib/api'

export function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<CustomerNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [state, setState] = useState<'idle' | 'ready' | 'error'>('idle')
  const wrapper = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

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

  return <div ref={wrapper} className="static sm:relative" onKeyDown={(event) => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    setOpen(false)
    buttonRef.current?.focus()
  }}>
    <button ref={buttonRef} type="button" aria-expanded={open} aria-controls="notification-panel" onClick={() => { if (state === 'error') setState('idle'); setOpen((current) => !current) }} className="rounded-lg px-2.5 py-2 text-stone-700 transition hover:bg-orange-50 hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:px-3">
      Notifications
      {unreadCount > 0 && <span aria-label={`${unreadCount} unread notifications`} className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-orange-700 px-1.5 text-xs leading-5 text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {open && <section id="notification-panel" aria-label="Notifications" className="absolute inset-x-4 top-full z-40 mt-2 rounded-2xl border border-stone-200 bg-white p-3 shadow-xl sm:inset-x-auto sm:left-0 sm:right-auto sm:mt-2 sm:w-[22rem]">
      <div className="flex items-center justify-between gap-3 px-2 py-1"><h2 className="font-semibold">Notifications</h2>{state === 'ready' && <span className="text-xs text-stone-500">{unreadCount} unread</span>}</div>
      {state === 'idle' && <p role="status" className="p-4 text-sm text-stone-600">Loading notifications…</p>}
      {state === 'error' && <div role="alert" className="p-4 text-sm text-red-700"><p>Could not load notifications.</p><button type="button" onClick={() => setState('idle')} className="mt-2 font-semibold underline underline-offset-4">Try again</button></div>}
      {state === 'ready' && items.length === 0 && <p className="p-4 text-sm text-stone-600">You have no notifications yet.</p>}
      {state === 'ready' && items.length > 0 && <ul className="mt-2 max-h-[min(24rem,60vh)] space-y-1 overflow-y-auto">{items.map((item) => <li key={item.id}><Link to={item.tracking_path ?? '/account'} onClick={() => { setOpen(false); void read(item) }} className={`block rounded-xl p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${item.read_at ? 'hover:bg-stone-50' : 'bg-orange-50 hover:bg-orange-100'}`}><div className="flex items-start justify-between gap-3"><span className="font-semibold text-stone-900">{item.title}</span>{!item.read_at && <span className="mt-0.5 shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-orange-800">Unread</span>}</div><p className="mt-1 text-sm leading-5 text-stone-700">{item.message}</p><time className="mt-2 block text-xs text-stone-500">{new Date(item.created_at).toLocaleString()}</time></Link></li>)}</ul>}
    </section>}
  </div>
}
