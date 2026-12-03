import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useCart } from '../cart/context'
import { ProductDetailDialog } from '../components/ProductDetailDialog'
import { ProductMedia } from '../components/ProductMedia'
import { ApiError, createOrder, pickupSlots } from '../lib/api'
import { quoteCart, type CartQuote } from '../lib/cart-api'
import { MAX_QUANTITY, type CartLine } from '../lib/cart-domain'
import {
  buildCheckoutPayload,
  checkoutErrorGuidance,
  checkoutPayloadFingerprint,
  createCheckoutKey,
  createIdempotencyKeyStore,
  dateInTimeZone,
  formatPickupSlot,
  toCheckoutFailure,
  type CheckoutBlocker,
  type CheckoutRecovery,
  type CheckoutSlot,
  type IdempotencyKeyStore,
  type PickupMode,
} from '../lib/checkout'
import { euro, publicMenu, type PublicMenu, type PublicProduct } from '../lib/public-menu'

function EmptyCart() {
  return <main id="public-main" className="sofra-container flex-1 py-24 text-center">
    <h1 className="font-display text-5xl text-sofra-ivory">Your cart is empty.</h1>
    <p className="mt-4 text-sofra-ivory/55">Choose a branch and add dishes to review a pickup cart.</p>
    <Link to="/menu" className="mt-8 inline-block rounded-sofra bg-sofra-ivory px-6 py-3 font-semibold text-sofra-teal hover:bg-sofra-ivory-deep">Browse menus</Link>
  </main>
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

  return <li className="border-t border-sofra-ivory/15 py-6 first:border-t-0 first:pt-0">
    <div className="flex gap-4 sm:gap-6">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-sofra bg-white/[0.05] sm:h-28 sm:w-28">
        <ProductMedia imageUrl={image} name={name} className="h-full w-full object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 break-words font-display text-2xl leading-tight text-sofra-ivory">{name}</h2>
          <strong className="shrink-0 tabular-nums text-lg text-sofra-ivory">{valid ? euro(quote.line_total_cents!) : 'Needs review'}</strong>
        </div>
        {choices.length > 0 && <p className="mt-2 text-sm leading-6 text-sofra-ivory/55">{choices.join(' · ')}</p>}
        {line.note && <p className="mt-1 text-sm leading-6 text-sofra-ivory/55">Note: {line.note}</p>}
        <p className="mt-2 text-sm tabular-nums text-sofra-ivory/55">{valid ? `${euro(quote.unit_price_cents!)} each` : `${euro(line.snapshot.unitCents)} saved price estimate`}</p>
        {changed && <p className="mt-2 text-sm text-sofra-ivory" role="status">Price changed from {euro(line.snapshot.unitCents)} to {euro(quote.unit_price_cents!)} each. Review the updated subtotal below.</p>}
        {quote && !quote.valid && <p className="mt-2 text-sm text-sofra-error-on-dark" role="alert">{quote.reason}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2"><button type="button" aria-label={`Decrease ${name} quantity`} disabled={busy || line.quantity <= 1} onClick={() => onQuantity(line.quantity - 1)} className="h-11 w-11 rounded-sofra border border-sofra-ivory/25 text-lg disabled:opacity-40">−</button><span className="min-w-6 text-center tabular-nums" aria-live="polite">{line.quantity}</span><button type="button" aria-label={`Increase ${name} quantity`} disabled={busy || line.quantity >= MAX_QUANTITY} onClick={() => onQuantity(line.quantity + 1)} className="h-11 w-11 rounded-sofra border border-sofra-ivory/25 text-lg disabled:opacity-40">+</button></div>
          <button type="button" disabled={busy} onClick={onEdit} className="text-sm font-semibold text-sofra-ivory underline underline-offset-4 disabled:opacity-40">Edit</button>
          <button type="button" disabled={busy} onClick={onRemove} className="text-sm font-semibold text-sofra-ivory/55 underline underline-offset-4 hover:text-sofra-error-on-dark disabled:opacity-40">Remove</button>
        </div>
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
  const [pickupMode, setPickupMode] = useState<PickupMode>('asap')
  const [scheduledDate, setScheduledDate] = useState('')
  const [slots, setSlots] = useState<CheckoutSlot[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [slotsError, setSlotsError] = useState('')
  const [slotsAttempt, setSlotsAttempt] = useState(0)
  const [selectedSlotStart, setSelectedSlotStart] = useState('')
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

  useEffect(() => { document.title = 'Checkout | Sofra'; return () => { document.title = 'Sofra' } }, [])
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
    if (pickupMode !== 'scheduled' || !branchId || !scheduledDate) {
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
  }, [pickupMode, branchId, scheduledDate, slotsAttempt])

  useEffect(() => { setSelectedSlotStart('') }, [pickupMode, scheduledDate])
  useEffect(() => {
    if (!selectedSlotStart) return
    if (!slots.some((slot) => slot.starts_at === selectedSlotStart && slot.available)) setSelectedSlotStart('')
  }, [slots, selectedSlotStart])
  useEffect(() => { if (submitError) alertRef.current?.focus() }, [submitError])

  const available = useMemo(() => new Map(menu?.categories.flatMap((category) => category.products.map((product) => [product.id, { product, categoryName: category.name }] as const)) ?? []), [menu])

  if (!branchId || !cart.cart.lines.length || !cart.cart.branch) return <EmptyCart />

  const branch = cart.cart.branch
  const byId = new Map(quote?.lines.map((line) => [line.id, line]) ?? [])
  const changed = quote?.lines.filter((line) => line.valid && line.unit_price_cents !== cart.cart.lines.find((saved) => saved.id === line.id)?.snapshot.unitCents) ?? []
  const reviewed = Boolean(quote?.valid && quote.subtotal_cents !== null && !changed.length && !checking && !quoteError && quote.lines.length === cart.cart.lines.length)
  const selectedSlot = selectedSlotStart ? slots.find((slot) => slot.starts_at === selectedSlotStart) ?? null : null
  const scheduledReady = pickupMode === 'asap' || Boolean(selectedSlot?.available && selectedSlot.remaining > 0)
  const canSubmit = Boolean(user && !authLoading && reviewed && scheduledReady && !submitting && !checking && !quoteError)
  const today = timezone ? dateInTimeZone(new Date(), timezone) : ''
  const needsSignIn = !authLoading && !user
  const acknowledge = () => { if (!quote?.valid) return; cart.acknowledgePrices(Object.fromEntries(quote.lines.filter((line) => line.unit_price_cents !== null).map((line) => [line.id, line.unit_price_cents as number]))) }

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

  return <main id="public-main" className="sofra-container flex-1 pb-24 pt-10 sm:pt-14">
    <Link to={`/menu/${branch.id}`} className="text-sm font-semibold text-sofra-ivory underline underline-offset-4">← Back to {branch.name} menu</Link>
    <div className="mt-8 max-w-3xl"><p className="text-xs font-semibold uppercase tracking-[0.25em] text-sofra-ivory/60">Pickup from {branch.restaurantName}</p><h1 className="mt-3 font-display text-5xl text-sofra-ivory sm:text-6xl">Your cart</h1><p className="mt-3 text-sofra-ivory/55">Review your dishes, choose a pickup time and place the order.</p></div>
    {notice && <p className="mt-6 text-sm text-sofra-ivory" role="status">{notice}</p>}
    {checking && <p className="mt-6 text-sm text-sofra-ivory/55" role="status">Checking current menu prices and availability…</p>}
    {quoteError && <div className="mt-6 rounded-sofra border border-sofra-error-on-dark/30 p-4 text-sm text-sofra-error-on-dark" role="alert"><p>{quoteError}</p><button type="button" disabled={submitting} onClick={() => setAttempt((value) => value + 1)} className="mt-3 font-semibold underline disabled:opacity-40">Try again</button></div>}
    <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16">
      <section aria-label="Cart items"><ul>{cart.cart.lines.map((line) => <CartLineView key={line.id} line={line} quote={byId.get(line.id)} busy={submitting}
        onQuantity={(quantity) => { cart.setQuantity(line.id, quantity); setNotice('') }}
        onEdit={() => { const found = available.get(line.productId); if (found) setEditing({ line, ...found }); else setNotice('This dish is unavailable in the public menu. Remove it to continue.') }}
        onRemove={() => { cart.remove(line.id); setNotice('Item removed.') }} />)}</ul>
        <div className="mt-5 border-t border-sofra-ivory/15 pt-5">{clearPrompt ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm"><span>Remove every item from this cart?</span><button type="button" disabled={submitting} onClick={() => setClearPrompt(false)} className="min-h-11 rounded-sofra border border-sofra-ivory/25 px-4 py-2 disabled:opacity-40">Keep cart</button><button type="button" disabled={submitting} onClick={() => { cart.clear(); setClearPrompt(false) }} className="min-h-11 rounded-sofra border border-sofra-error-on-dark/40 px-4 py-2 text-sofra-error-on-dark disabled:opacity-40">Clear cart</button></div> : <button type="button" disabled={submitting} onClick={() => setClearPrompt(true)} className="text-sm text-sofra-ivory/55 underline underline-offset-4 hover:text-sofra-error-on-dark disabled:opacity-40">Clear cart</button>}</div>
      </section>
      <aside aria-label="Cart summary"><div className="rounded-sofra border border-sofra-ivory/15 bg-white/[0.035] p-6 lg:sticky lg:top-8"><h2 className="font-display text-2xl text-sofra-ivory">Order summary</h2>
        <p className="mt-4 text-sm text-sofra-ivory/55">{cart.count} {cart.count === 1 ? 'item' : 'items'} · {branch.name}</p>
        <div className="mt-6 flex items-baseline justify-between border-t border-sofra-ivory/15 pt-5"><span className="text-sofra-ivory/75">Subtotal</span><strong className="text-2xl tabular-nums text-sofra-ivory">{quote?.valid && quote.subtotal_cents !== null && !checking ? euro(quote.subtotal_cents) : checking ? 'Checking…' : '—'}</strong></div>
        <p className="mt-3 text-xs leading-5 text-sofra-ivory/55">Prices and availability are rechecked with the restaurant immediately before the order is placed.</p>
        <dl className="mt-4 space-y-2 border-t border-sofra-ivory/10 pt-4 text-xs leading-5 text-sofra-ivory/55">
          <div className="flex flex-wrap justify-between gap-2"><dt>Payment</dt><dd className="text-sofra-ivory/80">At pickup, at the branch</dd></div>
          <div className="flex flex-wrap justify-between gap-2"><dt>Pickup</dt><dd className="text-right text-sofra-ivory/80">{pickupMode === 'asap' ? 'As soon as possible' : selectedSlot && timezone ? formatPickupSlot(selectedSlot.starts_at, selectedSlot.ends_at, timezone) : 'Choose a scheduled time'}</dd></div>
        </dl>
        {quote && !quote.valid && <p className="mt-5 text-sm text-sofra-error-on-dark" role="alert">Some items need attention. Edit or remove the affected lines before placing the order.</p>}
        {changed.length > 0 && <div className="mt-5"><p className="text-sm text-sofra-ivory">Menu prices changed since these items were added.</p><button type="button" disabled={submitting} onClick={acknowledge} className="mt-3 w-full rounded-sofra bg-sofra-ivory px-4 py-3 font-semibold text-sofra-teal hover:bg-sofra-ivory-deep disabled:opacity-40">Acknowledge updated prices</button></div>}

        <section className="mt-6 border-t border-sofra-ivory/15 pt-5" aria-labelledby="checkout-heading">
          <h2 id="checkout-heading" className="font-display text-xl text-sofra-ivory">Place your order</h2>
          {needsSignIn ? <div className="mt-3 rounded-sofra border border-sofra-ivory/25 bg-sofra-ivory/[0.06] p-4 text-sm text-sofra-ivory/80">
            <p>Sign in to place this pickup order. Your cart stays saved on this device.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <Link to="/login" state={{ from: '/cart' }} className="rounded-sofra bg-sofra-ivory px-4 py-2 font-semibold text-sofra-teal hover:bg-sofra-ivory-deep">Sign in</Link>
              <Link to="/register" state={{ from: '/cart' }} className="rounded-sofra border border-sofra-ivory/25 px-4 py-2 font-semibold text-sofra-ivory/85 hover:border-sofra-ivory/45 hover:text-sofra-ivory">Create account</Link>
            </div>
          </div> : <fieldset className="mt-4" disabled={submitting}>
            <legend className="text-sm font-semibold text-sofra-ivory/85">Pickup time</legend>
            <div className="mt-3 grid gap-2 text-sm text-sofra-ivory/85">
              <label className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-sofra border px-3 py-3 transition-colors duration-200 ${pickupMode === 'asap' ? 'border-sofra-ivory/45 bg-white/[0.06]' : 'border-sofra-ivory/20 hover:border-sofra-ivory/35'}`}>
                <input type="radio" name="pickup-mode" value="asap" checked={pickupMode === 'asap'} onChange={() => setPickupMode('asap')} className="mt-1" />
                <span><span className="block font-semibold">As soon as possible</span><span className="mt-0.5 block text-xs leading-5 text-sofra-ivory/55">The branch confirms an estimated ready time after accepting.</span></span>
              </label>
              <label className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-sofra border px-3 py-3 transition-colors duration-200 ${pickupMode === 'scheduled' ? 'border-sofra-ivory/45 bg-white/[0.06]' : 'border-sofra-ivory/20 hover:border-sofra-ivory/35'}`}>
                <input type="radio" name="pickup-mode" value="scheduled" checked={pickupMode === 'scheduled'} onChange={() => setPickupMode('scheduled')} className="mt-1" />
                <span><span className="block font-semibold">Schedule a pickup time</span><span className="mt-0.5 block text-xs leading-5 text-sofra-ivory/55">Choose an available slot for this branch.</span></span>
              </label>
            </div>

            {pickupMode === 'scheduled' && <div className="mt-4 space-y-3">
              <label htmlFor="pickup-date" className="block text-sm font-semibold text-sofra-ivory/85">Pickup date
                <input id="pickup-date" type="date" value={scheduledDate} min={today || undefined} disabled={!timezone || submitting} onChange={(event) => { setScheduledDate(event.target.value); setSelectedSlotStart('') }} className="mt-2 block w-full rounded-sofra border border-sofra-ivory/25 bg-sofra-teal-deep/60 px-4 py-3 text-sofra-ivory disabled:opacity-50" />
              </label>
              {!timezone && <p className="text-sm text-sofra-ivory/55" role="status">Loading branch pickup times…</p>}
              {slotsLoading && <p className="text-sm text-sofra-ivory/55" role="status">Loading available pickup times…</p>}
              {slotsError && <div role="alert" className="rounded-sofra border border-sofra-error-on-dark/30 p-3 text-sm text-sofra-error-on-dark"><p>{slotsError}</p><button type="button" onClick={() => setSlotsAttempt((value) => value + 1)} className="mt-2 font-semibold underline">Try again</button></div>}
              {!slotsLoading && !slotsError && timezone && slots.length === 0 && <p className="text-sm text-sofra-ivory/55">No pickup times are available for this date.</p>}
              {timezone && slots.length > 0 && <fieldset>
                <legend className="text-sm font-semibold text-sofra-ivory/85">Available times</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {slots.map((slot) => {
                    const label = formatPickupSlot(slot.starts_at, slot.ends_at, timezone)
                    return <label key={slot.starts_at} className={`flex min-h-11 items-center gap-2 rounded-sofra border px-3 py-2 text-sm ${slot.available ? 'border-sofra-ivory/25 text-sofra-ivory' : 'border-sofra-ivory/15 text-sofra-ivory/40'}`}>
                      <input type="radio" name="pickup-slot" value={slot.starts_at} checked={selectedSlotStart === slot.starts_at} disabled={!slot.available || submitting} onChange={() => setSelectedSlotStart(slot.starts_at)} />
                      <span className="tabular-nums">{label}</span>
                      {!slot.available && <span className="text-xs">Full</span>}
                    </label>
                  })}
                </div>
              </fieldset>}
            </div>}

            <div className="mt-5 border-t border-sofra-ivory/15 pt-5">
              <button type="button" onClick={() => void submitOrder()} disabled={!canSubmit} aria-describedby={submitError ? 'checkout-error' : undefined} className="w-full rounded-sofra bg-sofra-ivory px-4 py-3 font-semibold text-sofra-teal hover:bg-sofra-ivory-deep disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Placing order…' : quote?.valid && quote.subtotal_cents !== null ? `Place order · ${euro(quote.subtotal_cents)}` : 'Place order'}
              </button>
              {!submitting && !reviewed && <p className="mt-2 text-xs text-sofra-ivory/55">{checking ? 'Checking current prices…' : changed.length ? 'Acknowledge the updated prices first.' : quote && !quote.valid ? 'Resolve the items that need attention first.' : 'Waiting for the current quote.'}</p>}
              {!submitting && reviewed && pickupMode === 'scheduled' && !selectedSlot && <p className="mt-2 text-xs text-sofra-ivory/55">Choose an available pickup time to continue.</p>}
            </div>
          </fieldset>}

          {submitError && <div id="checkout-error" ref={alertRef} tabIndex={-1} role="alert" aria-live="assertive" className="mt-4 rounded-sofra border border-sofra-error-on-dark/30 bg-sofra-error/10 p-4 text-sm text-sofra-error-on-dark">
            <p>{submitError}</p>
            {Object.entries(submitFields).map(([field, messages]) => messages.map((message, index) => <p key={`${field}-${index}`} className="mt-1">{field}: {message}</p>))}
            {submitRecovery === 'sign-in' && <Link to="/login" state={{ from: '/cart' }} className="mt-3 inline-block font-semibold underline">Sign in and return to checkout</Link>}
          </div>}
        </section>

        <Link to={`/menu/${branch.id}`} className="mt-6 inline-block text-sm font-semibold text-sofra-ivory/75 underline underline-offset-4 hover:text-sofra-ivory">Add more dishes</Link>
      </div></aside>
    </div>
    {editing && <ProductDetailDialog key={editing.line.id} product={editing.product} categoryName={editing.categoryName} restaurantName={branch.restaurantName} branch={branch} initialLine={editing.line} onDismiss={() => setEditing(null)} onSaved={(message) => setNotice(message)} />}
  </main>
}
