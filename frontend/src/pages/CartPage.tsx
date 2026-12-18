import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useCart } from '../cart/context'
import { ProductDetailDialog } from '../components/ProductDetailDialog'
import { PlateIllustration, ProductMedia } from '../components/ProductMedia'
import { BranchPickupCard } from '../components/BranchPickupCard'
import { buttonStyles } from '../components/ui/buttonStyles'
import { ApiError, createOrder, pickupSlots } from '../lib/api'
import { quoteCart, type CartQuote } from '../lib/cart-api'
import { MAX_QUANTITY, type CartBranch, type CartLine } from '../lib/cart-domain'
import {
  bookingDayProblem,
  bookingWindowMessage,
  buildCheckoutPayload,
  checkoutErrorGuidance,
  checkoutPayloadFingerprint,
  createCheckoutKey,
  createIdempotencyKeyStore,
  dateInTimeZone,
  extraFieldMessages,
  formatPickupSlot,
  groupSlotsByPartOfDay,
  partOfDayLabels,
  toCheckoutFailure,
  type CheckoutBlocker,
  type CheckoutRecovery,
  type CheckoutSlot,
  type IdempotencyKeyStore,
  type PartOfDay,
  type PickupMode,
} from '../lib/checkout'
import { euro, publicMenu, type PublicMenu, type PublicProduct } from '../lib/public-menu'
import { addDays, nextOpening, nextOpeningLabel, openingState } from '../lib/restaurant-hours'

function EmptyCart() {
  return <main id="public-main" className="sofra-container flex-1 py-14 sm:py-20">
    <div className="mx-auto max-w-xl rounded-sofra-lg border border-sofra-line bg-sofra-field px-6 py-10 text-center shadow-sofra-sm sm:px-10 sm:py-12">
      <div className="mx-auto flex h-28 w-40 items-center justify-center rounded-sofra bg-sofra-sand"><PlateIllustration className="h-20 w-auto" /></div>
      <h1 className="mt-6 font-display text-3xl text-sofra-teal sm:text-4xl">Your cart is empty</h1>
      <p className="mx-auto mt-3 max-w-sm text-base leading-7 text-sofra-muted">Add dishes from a restaurant’s menu and they’ll appear here. Your cart is saved on this device.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link to="/menu" className={buttonStyles({ variant: 'primary' })}>Find a restaurant</Link>
        <Link to="/#how-it-works" className={buttonStyles({ variant: 'secondary' })}>How pickup works</Link>
      </div>
    </div>
  </main>
}

type NoticeTone = 'info' | 'warning' | 'error'

const noticeTones: Record<NoticeTone, { box: string; title: string }> = {
  info: { box: 'border-sofra-line bg-sofra-field', title: 'text-sofra-teal' },
  warning: { box: 'border-sofra-warning/40 bg-sofra-warning-soft', title: 'text-sofra-warning' },
  error: { box: 'border-sofra-error/40 bg-sofra-error-soft', title: 'text-sofra-error' },
}

function CartNotice({ tone, title, children, actions, role = 'status', id, noticeRef }: {
  tone: NoticeTone
  title: string
  children?: ReactNode
  actions?: ReactNode
  role?: 'status' | 'alert'
  id?: string
  noticeRef?: Ref<HTMLDivElement>
}) {
  const style = noticeTones[tone]
  return <div id={id} ref={noticeRef} tabIndex={noticeRef ? -1 : undefined} role={role} className={`rounded-sofra border p-4 text-sm leading-6 text-sofra-ink outline-none sm:p-5 ${style.box}`}>
    <p className={`font-semibold ${style.title}`}>{title}</p>
    {children && <div className="mt-1">{children}</div>}
    {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
}

function TrashIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4" /></svg>
}

const destructiveText = 'inline-flex min-h-11 items-center gap-1.5 rounded-sofra-sm px-2 text-sm font-semibold text-sofra-error transition-colors duration-200 hover:bg-sofra-error-soft disabled:opacity-40'

function PayAtCounter() {
  return <div className="flex gap-3 rounded-sofra bg-sofra-teal p-4 text-sofra-on-teal">
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 h-6 w-6 shrink-0 text-sofra-saffron" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18M7 15h3" /></svg>
    <div>
      <p className="font-semibold">Pay at the counter</p>
      <p className="mt-0.5 text-sm leading-6 text-sofra-on-teal-muted">You pay when you collect your order. Nothing is charged online.</p>
    </div>
  </div>
}

const choiceCard = 'group flex cursor-pointer items-start gap-3 rounded-sofra border border-sofra-field-border bg-sofra-field p-3.5 transition-colors duration-200 hover:border-sofra-teal has-checked:border-sofra-teal has-checked:bg-sofra-teal-soft has-focus-visible:ring-2 has-focus-visible:ring-sofra-paprika has-focus-visible:ring-offset-2 has-disabled:cursor-not-allowed has-disabled:border-sofra-line has-disabled:bg-sofra-paper has-disabled:hover:border-sofra-line'

function ChoiceDot({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-sofra-field-border bg-sofra-field transition-colors duration-200 group-has-checked:border-sofra-teal group-has-disabled:border-sofra-line ${className}`.trim()}>
    <span className="h-2.5 w-2.5 scale-0 rounded-full bg-sofra-teal transition-transform duration-150 group-has-checked:scale-100" />
  </span>
}

function checkoutBlockerMessage(reason: CheckoutBlocker): string {
  switch (reason) {
    case 'empty-cart': return 'Your cart is empty.'
    case 'quote-missing': return 'Wait for the current price check before placing the order.'
    case 'quote-invalid': return 'Some items need attention. Edit or remove them first.'
    case 'quote-mismatch': return 'The cart changed while checking out. Review it and try again.'
    case 'prices-changed': return 'Menu prices changed. Acknowledge the updated total before placing the order.'
    case 'slot-required': return 'Choose an available pickup time.'
    case 'slot-unavailable': return 'That pickup time is no longer available. Choose another time.'
  }
}

type RemovedLine = { line: CartLine; index: number; branch: CartBranch; at: number }

const UNDO_MS = 10000

/**
 * "Removed · Undo" for a single dish. Undo gets focus, because the Remove button it
 * replaces is gone. The timer pauses while the toast is hovered or focused, and
 * Escape closes it.
 */
function UndoToast({ removed, onUndo, onDismiss }: { removed: RemovedLine; onUndo: () => void; onDismiss: () => void }) {
  const undoRef = useRef<HTMLButtonElement>(null)
  const [paused, setPaused] = useState(false)
  const name = removed.line.snapshot.name

  useEffect(() => { undoRef.current?.focus() }, [removed.at])
  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(onDismiss, UNDO_MS)
    return () => window.clearTimeout(timer)
  }, [paused, removed.at, onDismiss])

  return <div role="status" aria-live="polite"
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
    onFocus={() => setPaused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false) }}
    onKeyDown={(event) => { if (event.key === 'Escape') onDismiss() }}
    className="fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-sofra bg-sofra-teal py-2 pl-4 pr-2 text-sm text-sofra-on-teal shadow-sofra-lg ring-1 ring-sofra-on-teal/30 lg:bottom-6">
    <p className="min-w-0 flex-1 truncate">Removed <span className="font-semibold">{name}</span></p>
    <button ref={undoRef} type="button" onClick={onUndo} aria-label={`Undo: put ${name} back in your cart`}
      className="min-h-11 shrink-0 rounded-sofra-sm px-3 font-semibold text-sofra-saffron underline-offset-4 outline-none transition-colors duration-200 hover:bg-white/10 hover:underline focus-visible:ring-2 focus-visible:ring-sofra-saffron">Undo</button>
    <button type="button" onClick={onDismiss} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sofra-sm text-sofra-on-teal-muted outline-none transition-colors duration-200 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-sofra-saffron">
      <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
    </button>
  </div>
}

function CartLineView({ line, quote, busy, onQuantity, onEdit, onRemove }: {
  line: CartLine
  quote: CartQuote['lines'][number] | undefined
  busy: boolean
  onQuantity: (quantity: number) => void
  onEdit: () => void
  onRemove: () => void
}) {
  const valid = quote?.valid && quote.unit_price_cents !== null && quote.line_total_cents !== null
  const changed = valid && quote.unit_price_cents !== line.snapshot.unitCents
  const name = quote?.name ?? line.snapshot.name
  const choices = valid ? quote.choices.map((choice) => choice.name) : line.snapshot.choiceNames
  const image = quote?.image_url ?? line.snapshot.imageUrl
  const unavailable = Boolean(quote && !quote.valid)
  const stepper = 'flex h-11 w-11 items-center justify-center text-lg text-sofra-teal transition-colors duration-200 hover:bg-sofra-teal-soft disabled:opacity-40 disabled:hover:bg-transparent'

  return <li id={`cart-line-${line.id}`} tabIndex={-1} className={`rounded-sofra border bg-sofra-field p-4 shadow-sofra-sm outline-none focus-visible:ring-2 focus-visible:ring-sofra-paprika sm:p-5 ${unavailable ? 'border-sofra-error/50' : changed ? 'border-sofra-warning/50' : 'border-sofra-line'}`}>
    <div className="flex gap-4 sm:gap-5">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-sofra-sm sm:h-24 sm:w-24">
        <ProductMedia imageUrl={image} name={name} className="h-full w-full" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <h2 className="min-w-0 break-words font-display text-xl leading-snug text-sofra-teal sm:text-2xl">{name}</h2>
          {valid ? <strong className="shrink-0 text-lg tabular-nums text-sofra-ink">{euro(quote.line_total_cents!)}</strong> : !unavailable && <span className="shrink-0 text-sm text-sofra-muted">Checking...</span>}
        </div>
        {choices.length > 0 && <p className="mt-1 text-sm leading-6 text-sofra-muted">{choices.join(' · ')}</p>}
        {line.note && <p className="mt-1 text-sm leading-6 text-sofra-muted">Note: {line.note}</p>}
        {!unavailable && <p className="mt-1 text-sm tabular-nums text-sofra-muted">
          {changed
            ? <span className="font-semibold text-sofra-warning">Now {euro(quote.unit_price_cents!)} each <span className="font-normal text-sofra-muted">(was {euro(line.snapshot.unitCents)})</span></span>
            : valid ? `${euro(quote.unit_price_cents!)} each` : `${euro(line.snapshot.unitCents)} each when added`}
        </p>}
        {unavailable && <div role="alert" className="mt-3 rounded-sofra-sm bg-sofra-error-soft px-3 py-2.5 text-sm leading-6">
          <p className="font-semibold text-sofra-error">Can’t be ordered right now</p>
          {quote?.reason && <p className="text-sofra-ink">{quote.reason}</p>}
        </div>}
      </div>
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-sofra-line pt-3">
      {unavailable ? <span className="text-sm text-sofra-muted">Remove it, or edit it if the dish is still on the menu.</span> : <div className="flex items-center overflow-hidden rounded-sofra-sm border border-sofra-field-border">
        <button type="button" aria-label={`Decrease ${name} quantity`} disabled={busy || line.quantity <= 1} onClick={() => onQuantity(line.quantity - 1)} className={stepper}>−</button>
        <span className="min-w-9 text-center text-sm font-semibold tabular-nums text-sofra-ink" aria-live="polite">{line.quantity}</span>
        <button type="button" aria-label={`Increase ${name} quantity`} disabled={busy || line.quantity >= MAX_QUANTITY} onClick={() => onQuantity(line.quantity + 1)} className={stepper}>+</button>
      </div>}
      <div className="flex items-center gap-1">
        <button type="button" disabled={busy} onClick={onEdit} className="inline-flex min-h-11 items-center rounded-sofra-sm px-2 text-sm font-semibold text-sofra-teal underline underline-offset-4 transition-colors duration-200 hover:text-sofra-paprika-text disabled:opacity-40">Edit</button>
        <button type="button" disabled={busy} onClick={onRemove} aria-label={`Remove ${name}`} className={destructiveText}><TrashIcon />Remove</button>
      </div>
    </div>
  </li>
}

export function CartPage() {
  const cart = useCart()
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [quoteResult, setQuoteResult] = useState<{ key: string; value: CartQuote } | null>(null)
  const [quoteFailure, setQuoteFailure] = useState<{ key: string; message: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [menuResult, setMenuResult] = useState<{ branchId: number; value: PublicMenu } | null>(null)
  const [editing, setEditing] = useState<{ line: CartLine; product: PublicProduct; categoryName: string } | null>(null)
  const [clearPrompt, setClearPrompt] = useState(false)
  const [notice, setNotice] = useState('')
  const [removed, setRemoved] = useState<RemovedLine | null>(null)
  const dismissUndo = useCallback(() => setRemoved(null), [])
  const [pickupMode, setPickupMode] = useState<PickupMode>('asap')
  const [scheduledDate, setScheduledDate] = useState('')
  const [slots, setSlots] = useState<CheckoutSlot[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [slotsError, setSlotsError] = useState('')
  const [slotsAttempt, setSlotsAttempt] = useState(0)
  const [selectedSlotStart, setSelectedSlotStart] = useState('')
  // Desktop only: which part of the day's pickup times is shown. Null = pick one automatically.
  const [slotPart, setSlotPart] = useState<PartOfDay | null>(null)
  // Re-read every half minute, so "Closed now" and today's date follow the clock while the page is open.
  const [now, setNow] = useState(() => new Date())
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [submitFields, setSubmitFields] = useState<Record<string, string[]>>({})
  const [submitRecovery, setSubmitRecovery] = useState<CheckoutRecovery>('none')
  const submittingRef = useRef(false)
  const alertRef = useRef<HTMLDivElement>(null)
  const keyStore = useRef<IdempotencyKeyStore | null>(null)
  if (!keyStore.current) keyStore.current = createIdempotencyKeyStore(createCheckoutKey)

  // 0 means "no branch"; keeps the value a plain number inside the async handler.
  const branchId = cart.cart.branch?.id ?? 0
  const signature = JSON.stringify(cart.cart.lines.map(({ id, productId, choiceIds, quantity, note }) => [id, productId, choiceIds, quantity, note]))
  const quoteKey = `${branchId ?? ''}:${signature}`
  const quote = quoteResult?.key === quoteKey ? quoteResult.value : null
  const quoteError = quoteFailure?.key === quoteKey ? quoteFailure.message : ''
  const menu = menuResult?.branchId === branchId ? menuResult?.value ?? null : null
  const timezone = menu?.branch.timezone ?? null
  const today = timezone ? dateInTimeZone(now, timezone) : ''
  // ASAP is only taken while the branch is open (the API refuses it otherwise), so it is offered only when the hours say open.
  const asapOpen = Boolean(menu && timezone && openingState(menu.branch.opening_hours, timezone, now).state === 'open')
  const knownClosed = Boolean(menu && timezone) && !asapOpen
  const reopens = knownClosed && menu && timezone ? nextOpening(menu.branch.opening_hours, timezone, now) : null
  const reopensDate = reopens?.date ?? ''
  const advanceDays = menu?.branch.advance_booking_days ?? null
  const lastBookableDay = today && advanceDays !== null ? addDays(today, advanceDays) : null
  const dayProblem = pickupMode === 'scheduled' ? bookingDayProblem(scheduledDate, today, lastBookableDay) : null

  useEffect(() => { document.title = 'Your cart | Sofra'; return () => { document.title = 'Sofra' } }, [])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  // A closed branch can't take an ASAP order: start on "At a set time", on the day it next opens.
  useEffect(() => {
    if (!knownClosed) return
    setPickupMode((current) => current === 'asap' ? 'scheduled' : current)
    if (reopensDate) setScheduledDate((current) => current || reopensDate)
  }, [knownClosed, reopensDate])
  useEffect(() => {
    if (!branchId || !cart.cart.lines.length) return
    const controller = new AbortController()
    queueMicrotask(() => { if (!controller.signal.aborted) { setChecking(true); setQuoteFailure(null) } })
    quoteCart(branchId, cart.cart.lines, controller.signal).then((value) => {
      if (!controller.signal.aborted) setQuoteResult({ key: quoteKey, value })
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setQuoteFailure({ key: quoteKey, message: cause instanceof ApiError && cause.status === 404
        ? 'This branch is no longer available for pickup. Remove these items or browse another menu.'
        : cause instanceof Error ? cause.message : 'The cart could not be checked.' })
    }).finally(() => { if (!controller.signal.aborted) setChecking(false) })
    return () => controller.abort()
  // The signature changes only when quote inputs change; snapshots are display-only.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, signature, quoteKey, attempt])

  useEffect(() => {
    if (!branchId) return
    const controller = new AbortController()
    publicMenu.menu(branchId, controller.signal).then((value) => { if (!controller.signal.aborted) setMenuResult({ branchId, value }) }).catch(() => { if (!controller.signal.aborted) setMenuResult(null) })
    return () => controller.abort()
  }, [branchId, attempt])

  useEffect(() => {
    if (pickupMode !== 'scheduled' || !timezone) return
    setScheduledDate((current) => current || dateInTimeZone(new Date(), timezone))
  }, [pickupMode, timezone])

  useEffect(() => {
    // Outside the booking window the API returns no times, so there is nothing to ask for.
    if (pickupMode !== 'scheduled' || !branchId || !scheduledDate || dayProblem) {
      setSlots([])
      setSlotsLoading(false)
      setSlotsError('')
      return
    }
    const controller = new AbortController()
    setSlotsLoading(true)
    setSlotsError('')
    pickupSlots(branchId, scheduledDate, controller.signal).then((value) => {
      if (!controller.signal.aborted) setSlots(value)
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return
      setSlots([])
      setSlotsError(cause instanceof ApiError && (cause.status === 404 || cause.status === 409)
        ? 'Pickup is unavailable for this branch or date. Choose another date or use ASAP.'
        : cause instanceof Error ? cause.message : 'Pickup times could not be loaded.')
    }).finally(() => { if (!controller.signal.aborted) setSlotsLoading(false) })
    return () => controller.abort()
  }, [pickupMode, branchId, scheduledDate, slotsAttempt, dayProblem])

  useEffect(() => { setSelectedSlotStart(''); setSlotPart(null) }, [pickupMode, scheduledDate])
  useEffect(() => {
    if (!selectedSlotStart) return
    if (!slots.some((slot) => slot.starts_at === selectedSlotStart && slot.available)) setSelectedSlotStart('')
  }, [slots, selectedSlotStart])
  useEffect(() => { if (submitError) alertRef.current?.focus() }, [submitError])

  const available = useMemo(() => new Map(menu?.categories.flatMap((category) => category.products.map((product) => [product.id, { product, categoryName: category.name }] as const)) ?? []), [menu])

  function removeWithUndo(line: CartLine) {
    const saved = cart.cart.branch
    const index = cart.cart.lines.findIndex((existing) => existing.id === line.id)
    cart.remove(line.id)
    setNotice('')
    if (saved && index >= 0) setRemoved({ line, index, branch: saved, at: Date.now() })
  }

  function undoRemove() {
    if (!removed) return
    const restored = cart.restore(removed.branch, removed.line, removed.index)
    const id = removed.line.id
    setRemoved(null)
    if (restored) window.requestAnimationFrame(() => document.getElementById(`cart-line-${id}`)?.focus())
    else setNotice('That dish couldn’t be put back. Your cart now holds dishes from another restaurant.')
  }

  const undoToast = removed && <UndoToast key={removed.at} removed={removed} onUndo={undoRemove} onDismiss={dismissUndo} />

  if (!branchId || !cart.cart.lines.length || !cart.cart.branch) return <><EmptyCart />{undoToast}</>

  const branch = cart.cart.branch
  const byId = new Map(quote?.lines.map((line) => [line.id, line]) ?? [])
  const changed = quote?.lines.filter((line) => line.valid && line.unit_price_cents !== cart.cart.lines.find((saved) => saved.id === line.id)?.snapshot.unitCents) ?? []
  const reviewed = Boolean(quote?.valid && quote.subtotal_cents !== null && !changed.length && !checking && !quoteError && quote.lines.length === cart.cart.lines.length)
  const selectedSlot = selectedSlotStart ? slots.find((slot) => slot.starts_at === selectedSlotStart) ?? null : null
  // ASAP needs the branch open right now; a set time needs a free slot.
  const scheduledReady = pickupMode === 'asap' ? asapOpen : Boolean(selectedSlot?.available && selectedSlot.remaining > 0)
  const canSubmit = Boolean(user && !authLoading && reviewed && scheduledReady && !submitting && !checking && !quoteError)
  const slotGroups = timezone ? groupSlotsByPartOfDay(slots, timezone) : []
  const selectedPart = selectedSlot ? slotGroups.find((group) => group.slots.includes(selectedSlot))?.part : undefined
  const activePart = slotGroups.some((group) => group.part === slotPart)
    ? slotPart
    : selectedPart ?? slotGroups.find((group) => group.available > 0)?.part ?? slotGroups[0]?.part ?? null
  const needsSignIn = !authLoading && !user
  const acknowledge = () => { if (!quote?.valid) return; cart.acknowledgePrices(Object.fromEntries(quote.lines.filter((line) => line.unit_price_cents !== null).map((line) => [line.id, line.unit_price_cents as number]))) }

  const invalidLines = quote ? quote.lines.filter((line) => !line.valid) : []
  const total = quote?.valid && quote.subtotal_cents !== null && !checking ? quote.subtotal_cents : null
  const restaurantName = menu?.restaurant.name ?? branch.restaurantName

  // Display helpers only: they move focus or reuse existing cart actions and setters.
  function focusSection(id: string) {
    const element = document.getElementById(id)
    if (!element) return
    element.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    element.focus({ preventScroll: true })
  }
  function removeUnavailable() {
    for (const line of invalidLines) cart.remove(line.id)
    setNotice(invalidLines.length === 1 ? 'Removed 1 item that can’t be ordered.' : `Removed ${invalidLines.length} items that can’t be ordered.`)
  }
  function switchToAsap() {
    setPickupMode('asap')
    setSubmitError('')
    setSubmitRecovery('none')
  }

  async function submitOrder() {
    if (submittingRef.current) return
    if (!user) {
      setSubmitRecovery('sign-in')
      setSubmitError('Sign in to place this order. Your cart is saved on this device.')
      return
    }
    if (!quote || !quote.valid || quote.subtotal_cents === null) {
      setSubmitRecovery('none')
      setSubmitError('Review the current quote before placing the order.')
      return
    }
    if (checking) {
      setSubmitRecovery('none')
      setSubmitError('Wait for the latest price check to finish.')
      return
    }
    if (changed.length > 0) {
      setSubmitRecovery('none')
      setSubmitError('Acknowledge the updated prices before placing the order.')
      return
    }
    if (pickupMode === 'scheduled' && (!selectedSlot || !selectedSlot.available)) {
      setSubmitRecovery('refresh-slots')
      setSubmitError('Choose an available pickup time before placing the order.')
      return
    }
    if (pickupMode === 'asap' && !asapOpen) {
      setSubmitRecovery('none')
      setSubmitError('The restaurant is closed right now. Choose a pickup time instead.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setSubmitError('')
    setSubmitFields({})
    setSubmitRecovery('none')

    try {
      // Always re-quote immediately before submitting; the displayed quote may be minutes old.
      const fresh = await quoteCart(branchId, cart.cart.lines)
      setQuoteResult({ key: quoteKey, value: fresh })
      const freshChanged = fresh.lines.filter((line) => line.valid && line.unit_price_cents !== cart.cart.lines.find((saved) => saved.id === line.id)?.snapshot.unitCents)
      if (!fresh.valid || fresh.subtotal_cents === null) {
        setSubmitError('Some items need attention. Edit or remove them before placing the order.')
        return
      }
      if (freshChanged.length > 0) {
        setSubmitError('Menu prices changed. Acknowledge the updated total before placing the order.')
        return
      }

      let slot: CheckoutSlot | null = null
      if (pickupMode === 'scheduled') {
        if (!selectedSlotStart) {
          setSubmitRecovery('refresh-slots')
          setSubmitError('Choose an available pickup time before placing the order.')
          return
        }
        let latestSlots: CheckoutSlot[]
        try {
          latestSlots = await pickupSlots(branchId, scheduledDate)
        } catch {
          setSubmitRecovery('refresh-slots')
          setSubmitError('Pickup times could not be checked. Try again before placing the order.')
          return
        }
        setSlots(latestSlots)
        slot = latestSlots.find((entry) => entry.starts_at === selectedSlotStart) ?? null
        if (!slot || !slot.available || slot.remaining < 1) {
          setSelectedSlotStart('')
          setSubmitRecovery('refresh-slots')
          setSubmitError('That pickup time is no longer available. Choose another time.')
          return
        }
      }

      const built = buildCheckoutPayload({
        branchId,
        lines: cart.cart.lines,
        quote: fresh,
        pickupMode,
        scheduledSlotStart: selectedSlotStart,
        selectedSlot: slot,
      })
      if (!built.ok) {
        setSubmitRecovery('none')
        setSubmitError(checkoutBlockerMessage(built.reason))
        return
      }

      const order = await createOrder(built.payload, keyStore.current!.keyFor(checkoutPayloadFingerprint(built.payload)))
      cart.clear()
      navigate(`/orders/${order.id}`)
    } catch (cause) {
      const failure = toCheckoutFailure(cause)
      const guidance = checkoutErrorGuidance(failure)
      if (guidance.regenerateKey) keyStore.current?.invalidate()
      setSubmitRecovery(guidance.recovery)
      setSubmitError(guidance.message)
      setSubmitFields(failure.fields)
      if (guidance.recovery === 'refresh-quote') setAttempt((value) => value + 1)
      if (guidance.recovery === 'refresh-slots') { setSelectedSlotStart(''); setSlotsAttempt((value) => value + 1) }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const errorTitle: Record<CheckoutRecovery, string> = {
    'sign-in': 'Please sign in to continue',
    'refresh-slots': 'Choose another pickup time',
    'refresh-quote': 'Your cart needs another look',
    retry: 'Your order wasn’t placed',
    'fix-fields': 'Some details need fixing',
    none: 'Before you place your order',
  }
  const mainAction = needsSignIn
    ? null
    : changed.length > 0 && quote?.valid
      ? { label: 'Accept new prices', onClick: acknowledge, disabled: submitting }
      : reviewed && pickupMode === 'scheduled' && !selectedSlot
        ? { label: 'Choose a pickup time', onClick: () => focusSection('pickup-time'), disabled: submitting }
        : { label: submitting ? 'Placing order...' : 'Place order', onClick: () => void submitOrder(), disabled: !canSubmit }

  return <main id="public-main" className="sofra-container flex-1 pb-36 pt-8 sm:pt-12 lg:pb-20">
    <Link to={`/menu/${branch.id}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-sofra-teal underline underline-offset-4 transition-colors duration-200 hover:text-sofra-paprika-text"><span aria-hidden="true">←</span> {restaurantName} menu</Link>
    <div className="mt-4 max-w-3xl">
      <h1 className="font-display text-4xl leading-tight text-sofra-teal sm:text-5xl">Your cart</h1>
      <p className="mt-2 text-base text-sofra-muted">Pickup from <span className="font-semibold text-sofra-ink">{restaurantName}</span> · {branch.name}</p>
    </div>

    <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-12">
      <div className="min-w-0 space-y-4">
        <div id="cart-items" tabIndex={-1} className="space-y-3 outline-none">
          {notice && <CartNotice tone="info" title={notice} />}
          {checking && <p className="flex items-center gap-2 text-sm text-sofra-muted" role="status"><span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border-2 border-sofra-line border-t-sofra-teal motion-reduce:animate-none" />Checking prices and availability with the restaurant...</p>}
          {quoteError && <CartNotice tone="error" role="alert" title="We couldn’t check your cart" actions={<>
            <button type="button" disabled={submitting} onClick={() => setAttempt((value) => value + 1)} className={buttonStyles({ variant: 'primary', size: 'sm' })}>Try again</button>
            <Link to="/menu" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Browse restaurants</Link>
          </>}>{quoteError} Your cart is still saved on this device.</CartNotice>}
          {changed.length > 0 && <CartNotice tone="warning" title="Prices have changed" actions={quote?.valid
            ? <button type="button" disabled={submitting} onClick={acknowledge} className={buttonStyles({ variant: 'primary', size: 'sm' })}>Accept new prices</button>
            : undefined}>
            The restaurant updated the price of {changed.length === 1 ? '1 item' : `${changed.length} items`} since you added {changed.length === 1 ? 'it' : 'them'}. Check the new total, then accept it to continue.
          </CartNotice>}
          {invalidLines.length > 0 && <CartNotice tone="error" role="alert" title={invalidLines.length === 1 ? '1 item can’t be ordered' : `${invalidLines.length} items can’t be ordered`} actions={
            <button type="button" disabled={submitting} onClick={removeUnavailable} className={buttonStyles({ variant: 'danger', size: 'sm' })}>Remove {invalidLines.length === 1 ? 'it' : 'them'} from cart</button>
          }>The restaurant’s menu has changed. Remove or edit the marked {invalidLines.length === 1 ? 'item' : 'items'} to continue.</CartNotice>}
        </div>

        <section aria-label="Cart items"><ul className="space-y-3">{cart.cart.lines.map((line) => <CartLineView key={line.id} line={line} quote={byId.get(line.id)} busy={submitting}
          onQuantity={(quantity) => { cart.setQuantity(line.id, quantity); setNotice('') }}
          onEdit={() => { const found = available.get(line.productId); if (found) setEditing({ line, ...found }); else setNotice('This dish is no longer on the menu. Remove it to continue.') }}
          onRemove={() => removeWithUndo(line)} />)}</ul>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to={`/menu/${branch.id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Add more dishes</Link>
          {!clearPrompt && <button type="button" disabled={submitting} onClick={() => setClearPrompt(true)} className={destructiveText}><TrashIcon />Clear cart</button>}
        </div>
        {clearPrompt && <CartNotice tone="error" role="alert" title={`Remove all ${cart.count} ${cart.count === 1 ? 'item' : 'items'} from your cart?`} actions={<>
          <button type="button" disabled={submitting} onClick={() => { cart.clear(); setClearPrompt(false); setRemoved(null) }} className={buttonStyles({ variant: 'danger', size: 'sm' })}>Yes, clear cart</button>
          <button type="button" disabled={submitting} onClick={() => setClearPrompt(false)} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Keep my cart</button>
        </>}>This can’t be undone.</CartNotice>}

        <div className="pt-4">
          {menu ? <BranchPickupCard branch={menu.branch} idPrefix="cart" title={`Pickup from ${menu.restaurant.name}`} subtitle={menu.branch.name} showOpenState wide>
            <Link to={`/menu/${branch.id}`} className="sofra-link mt-4 inline-block text-sm">See the full {menu.restaurant.name} menu</Link>
          </BranchPickupCard> : <section className="rounded-sofra border border-sofra-line bg-sofra-field p-5" aria-label="Pickup details">
            <h2 className="font-display text-lg text-sofra-teal">Pickup from {branch.restaurantName}</h2>
            <p className="mt-1 text-sm text-sofra-muted">{branch.name}</p>
            <p className="mt-3 text-sm text-sofra-muted">Address and opening hours are on the restaurant’s menu page.</p>
            <Link to={`/menu/${branch.id}`} className="sofra-link mt-3 inline-block text-sm">Open the menu</Link>
          </section>}
        </div>
      </div>

      <aside aria-label="Order summary"><div className="rounded-sofra-lg border border-sofra-line bg-sofra-ivory p-5 shadow-sofra sm:p-6 lg:sticky lg:top-24">
        <h2 className="font-display text-2xl text-sofra-teal">Order summary</h2>
        <div className="mt-4 flex items-baseline justify-between gap-3 border-b border-sofra-line pb-4">
          <span className="text-sofra-ink">Total <span className="text-sm text-sofra-muted">· {cart.count} {cart.count === 1 ? 'item' : 'items'}</span></span>
          <strong className="text-3xl tabular-nums text-sofra-ink">{total !== null ? euro(total) : checking ? <span className="text-base font-normal text-sofra-muted">Checking...</span> : '—'}</strong>
        </div>

        {needsSignIn && <div className="mt-4 rounded-sofra border border-sofra-line bg-sofra-field p-4">
          <p className="font-semibold text-sofra-ink">Sign in to place your order</p>
          <p className="mt-1 text-sm leading-6 text-sofra-muted">Your cart stays saved on this device while you sign in.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <Link to="/login" state={{ from: '/cart' }} className={buttonStyles({ variant: 'primary' })}>Sign in</Link>
            <Link to="/register" state={{ from: '/cart' }} className={buttonStyles({ variant: 'secondary' })}>Create account</Link>
          </div>
        </div>}

        <div className="mt-4"><PayAtCounter /></div>

        <section className="mt-5" aria-labelledby="checkout-heading">
          <h2 id="checkout-heading" className="sr-only">Place your order</h2>
          {!needsSignIn && <fieldset disabled={submitting}>
            <legend id="pickup-time" tabIndex={-1} className="text-base font-semibold text-sofra-ink outline-none">When do you want to pick it up?</legend>
            <div className="mt-3 grid gap-2 text-sm text-sofra-ink">
              <label className={choiceCard}>
                <input type="radio" name="pickup-mode" value="asap" checked={pickupMode === 'asap'} disabled={knownClosed} onChange={() => setPickupMode('asap')} className="sr-only" />
                <ChoiceDot />
                <span><span className={`block font-semibold ${knownClosed ? 'text-sofra-muted' : ''}`}>As soon as possible</span><span className="mt-0.5 block text-sm leading-5 text-sofra-muted">{knownClosed
                  ? <><span className="font-semibold text-sofra-ink">Closed now</span>{reopens ? ` · ${nextOpeningLabel(reopens)}` : ''}</>
                  : 'The restaurant confirms a ready time when it accepts your order.'}</span></span>
              </label>
              <label className={choiceCard}>
                <input type="radio" name="pickup-mode" value="scheduled" checked={pickupMode === 'scheduled'} onChange={() => setPickupMode('scheduled')} className="sr-only" />
                <ChoiceDot />
                <span><span className="block font-semibold">At a set time</span><span className="mt-0.5 block text-sm leading-5 text-sofra-muted">Choose a day and an available time.</span></span>
              </label>
            </div>

            {pickupMode === 'scheduled' && <div className="mt-4 space-y-3">
              <label htmlFor="pickup-date" className="block text-sm font-semibold text-sofra-ink">Pickup day
                <input id="pickup-date" type="date" value={scheduledDate} min={today || undefined} max={lastBookableDay ?? undefined} aria-describedby={dayProblem ? 'pickup-date-problem' : undefined} disabled={!timezone || submitting} onChange={(event) => { setScheduledDate(event.target.value); setSelectedSlotStart('') }} className="sofra-field mt-2" />
              </label>
              {dayProblem && <p id="pickup-date-problem" className="text-sm text-sofra-error" role="status">
                {dayProblem === 'past' ? 'Choose today or a later day.' : `${bookingWindowMessage(advanceDays ?? 0)} Choose an earlier day.`}
              </p>}
              {!timezone && <p className="text-sm text-sofra-muted" role="status">Loading pickup times...</p>}
              {slotsLoading && <p className="text-sm text-sofra-muted" role="status">Loading available times...</p>}
              {slotsError && <CartNotice tone="error" role="alert" title="Pickup times couldn’t be loaded" actions={<>
                <button type="button" onClick={() => setSlotsAttempt((value) => value + 1)} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Try again</button>
                {asapOpen && <button type="button" onClick={switchToAsap} className={buttonStyles({ variant: 'text', size: 'sm' })}>Pick up as soon as possible</button>}
              </>}>{slotsError}</CartNotice>}
              {!slotsLoading && !slotsError && !dayProblem && timezone && slots.length === 0 && <p className="text-sm text-sofra-muted">No pickup times are left on this day. Try another day.</p>}
              {timezone && slots.length > 0 && <fieldset>
                <legend id="available-times" tabIndex={-1} className="text-sm font-semibold text-sofra-ink outline-none">Available times</legend>
                {/* Desktop: one part of the day at a time, so the summary stays short. Mobile keeps the full list. */}
                {slotGroups.length > 1 && <div role="group" aria-label="Part of the day" className="mt-2 hidden gap-1 rounded-sofra border border-sofra-line bg-sofra-field p-1 lg:flex">
                  {slotGroups.map((group) => {
                    const active = group.part === activePart
                    return <button key={group.part} type="button" aria-pressed={active} onClick={() => setSlotPart(group.part)}
                      className={`min-h-11 flex-1 rounded-sofra-sm px-2 py-1 text-sm font-semibold leading-tight transition-colors duration-200 ${active ? 'bg-sofra-teal text-sofra-on-teal' : 'text-sofra-teal hover:bg-sofra-teal-soft'}`}>
                      {partOfDayLabels[group.part]}
                      <span className={`block text-xs font-normal ${active ? 'text-sofra-on-teal-muted' : 'text-sofra-muted'}`}>{group.available} free</span>
                    </button>
                  })}
                </div>}
                <div className="mt-2 grid grid-cols-2 gap-2 lg:max-h-40 lg:grid-cols-3 lg:overflow-y-auto lg:p-0.5">
                  {slots.map((slot) => {
                    const label = formatPickupSlot(slot.starts_at, slot.ends_at, timezone)
                    const otherPart = activePart !== null && !slotGroups.find((group) => group.part === activePart)?.slots.includes(slot)
                    return <label key={slot.starts_at} className={`${choiceCard} items-center p-2.5 lg:justify-center lg:px-1 lg:py-2 ${otherPart ? 'lg:hidden' : ''}`}>
                      <input type="radio" name="pickup-slot" value={slot.starts_at} checked={selectedSlotStart === slot.starts_at} disabled={!slot.available || submitting} onChange={() => setSelectedSlotStart(slot.starts_at)} className="sr-only" />
                      <ChoiceDot className="lg:hidden" />
                      <span className={`text-sm tabular-nums ${slot.available ? 'text-sofra-ink' : 'text-sofra-muted line-through'}`}>{label}</span>
                      {!slot.available && <span className="ml-auto text-xs text-sofra-muted lg:sr-only">Full</span>}
                    </label>
                  })}
                </div>
                {selectedSlot && <p className="mt-2 hidden text-sm text-sofra-muted lg:block">Pickup at <span className="font-semibold tabular-nums text-sofra-ink">{formatPickupSlot(selectedSlot.starts_at, selectedSlot.ends_at, timezone)}</span></p>}
              </fieldset>}
            </div>}

            {/* Desktop: stays on screen at the bottom while the summary is taller than the window. */}
            <div className="mt-5 lg:sticky lg:bottom-0 lg:z-10 lg:-mx-6 lg:border-t lg:border-sofra-line lg:bg-sofra-ivory lg:px-6 lg:pb-5 lg:pt-4">
              <button type="button" onClick={() => void submitOrder()} disabled={!canSubmit} aria-describedby={submitError ? 'checkout-error' : undefined} className={buttonStyles({ variant: 'primary', size: 'lg', className: 'w-full' })}>
                {submitting ? 'Placing order...' : total !== null ? `Place order · ${euro(total)}` : 'Place order'}
              </button>
              {!submitting && !reviewed && <p className="mt-2 text-sm text-sofra-muted">{checking ? 'Checking current prices...' : changed.length ? 'Accept the new prices first.' : quote && !quote.valid ? 'Remove or edit the items that can’t be ordered first.' : quoteError ? 'Your cart needs to be checked again first.' : 'Checking your cart...'}</p>}
              {!submitting && reviewed && pickupMode === 'scheduled' && !selectedSlot && <p className="mt-2 text-sm text-sofra-muted">Choose an available pickup time to continue.</p>}
              {!submitting && reviewed && pickupMode === 'asap' && !asapOpen && <p className="mt-2 text-sm text-sofra-muted">{knownClosed ? 'The restaurant is closed now. Choose a pickup time instead.' : 'Checking opening hours...'}</p>}
            </div>
          </fieldset>}

          {submitError && <div className="mt-4"><CartNotice id="checkout-error" noticeRef={alertRef} tone="error" role="alert" title={errorTitle[submitRecovery]} actions={<>
            {submitRecovery === 'sign-in' && <Link to="/login" state={{ from: '/cart' }} className={buttonStyles({ variant: 'primary', size: 'sm' })}>Sign in and come back</Link>}
            {submitRecovery === 'refresh-slots' && <>
              <button type="button" onClick={() => focusSection('available-times')} className={buttonStyles({ variant: 'primary', size: 'sm' })}>See available times</button>
              {asapOpen && <button type="button" onClick={switchToAsap} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Pick up as soon as possible</button>}
            </>}
            {submitRecovery === 'refresh-quote' && <button type="button" onClick={() => focusSection('cart-items')} className={buttonStyles({ variant: 'primary', size: 'sm' })}>Review cart</button>}
            {submitRecovery === 'retry' && <button type="button" disabled={submitting} onClick={() => void submitOrder()} className={buttonStyles({ variant: 'primary', size: 'sm' })}>Try again</button>}
          </>}>
            <p>{submitError}</p>
            {extraFieldMessages(submitFields, submitError).map((message) => <p key={message} className="mt-1">{message}</p>)}
            {submitRecovery === 'retry' && !/cart is saved/i.test(submitError) && <p className="mt-1 text-sofra-muted">Your cart is still saved.</p>}
          </CartNotice></div>}
        </section>

        <p className="mt-4 text-sm leading-6 text-sofra-muted">Prices are checked with the restaurant again just before your order is placed.</p>
      </div></aside>
    </div>

    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-sofra-line bg-sofra-field pb-[env(safe-area-inset-bottom)] shadow-sofra-lg lg:hidden" role="region" aria-label="Cart total and next step">
      <div className="sofra-container flex items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="whitespace-nowrap text-xs text-sofra-muted">Pay at pickup</p>
          <p className="whitespace-nowrap text-xl font-semibold tabular-nums text-sofra-ink">{total !== null ? euro(total) : checking ? 'Checking...' : '—'}</p>
        </div>
        {needsSignIn ? <div className="flex shrink-0 gap-2">
          <Link to="/register" state={{ from: '/cart' }} className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'min-h-11 whitespace-nowrap' })}>Create account</Link>
          <Link to="/login" state={{ from: '/cart' }} className={buttonStyles({ variant: 'primary', size: 'sm', className: 'min-h-11 whitespace-nowrap' })}>Sign in</Link>
        </div> : mainAction && <button type="button" onClick={mainAction.onClick} disabled={mainAction.disabled} className={buttonStyles({ variant: 'primary', className: 'shrink-0 whitespace-nowrap' })}>{mainAction.label}</button>}
      </div>
    </div>
    {undoToast}
    {editing && <ProductDetailDialog key={editing.line.id} product={editing.product} categoryName={editing.categoryName} restaurantName={branch.restaurantName} branch={branch} initialLine={editing.line} onDismiss={() => setEditing(null)} onSaved={(message) => setNotice(message)} />}
  </main>
}
