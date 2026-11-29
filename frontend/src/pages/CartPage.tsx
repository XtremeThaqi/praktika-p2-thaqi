import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { useCart } from '../cart/context'
import { ProductDetailDialog } from '../components/ProductDetailDialog'
import { ProductMedia } from '../components/ProductMedia'
import { quoteCart, type CartQuote } from '../lib/cart-api'
import { MAX_QUANTITY, type CartLine } from '../lib/cart-domain'
import { euro, publicMenu, type PublicMenu, type PublicProduct } from '../lib/public-menu'

function EmptyCart() {
  return <main id="public-main" className="mx-auto w-full max-w-3xl flex-1 px-5 py-24 text-center sm:px-8">
    <h1 className="font-display text-5xl text-stone-50">Your cart is empty.</h1>
    <p className="mt-4 text-stone-400">Choose a branch and add dishes to review a pickup cart.</p>
    <Link to="/menu" className="mt-8 inline-block rounded-full bg-amber-300 px-6 py-3 font-semibold text-stone-950 hover:bg-amber-200">Browse menus</Link>
  </main>
}

function CartLineView({ line, quote, onQuantity, onEdit, onRemove }: {
  line: CartLine
  quote: CartQuote['lines'][number] | undefined
  onQuantity: (quantity: number) => void
  onEdit: () => void
  onRemove: () => void
}) {
  const valid = quote?.valid && quote.unit_price_cents !== null && quote.line_total_cents !== null
  const changed = valid && quote.unit_price_cents !== line.snapshot.unitCents
  const name = quote?.name ?? line.snapshot.name
  const choices = valid ? quote.choices.map((choice) => choice.name) : line.snapshot.choiceNames
  const image = quote?.image_url ?? line.snapshot.imageUrl

  return <li className="border-t border-white/10 py-6 first:border-t-0 first:pt-0">
    <div className="flex gap-4 sm:gap-6">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-white/[0.05] sm:h-28 sm:w-28">
        <ProductMedia imageUrl={image} name={name} className="h-full w-full object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 break-words font-display text-2xl leading-tight text-stone-100">{name}</h2>
          <strong className="shrink-0 tabular-nums text-lg text-stone-100">{valid ? euro(quote.line_total_cents!) : 'Needs review'}</strong>
        </div>
        {choices.length > 0 && <p className="mt-2 text-sm leading-6 text-stone-400">{choices.join(' · ')}</p>}
        {line.note && <p className="mt-1 text-sm leading-6 text-stone-400">Note: {line.note}</p>}
        <p className="mt-2 text-sm tabular-nums text-stone-400">{valid ? `${euro(quote.unit_price_cents!)} each` : `${euro(line.snapshot.unitCents)} saved estimate`}</p>
        {changed && <p className="mt-2 text-sm text-amber-200" role="status">Price changed from {euro(line.snapshot.unitCents)} to {euro(quote.unit_price_cents!)} each. Review the updated subtotal below.</p>}
        {quote && !quote.valid && <p className="mt-2 text-sm text-red-300" role="alert">{quote.reason}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2"><button type="button" aria-label={`Decrease ${name} quantity`} disabled={line.quantity <= 1} onClick={() => onQuantity(line.quantity - 1)} className="h-11 w-11 rounded-full border border-white/20 text-lg disabled:opacity-40">−</button><span className="min-w-6 text-center tabular-nums" aria-live="polite">{line.quantity}</span><button type="button" aria-label={`Increase ${name} quantity`} disabled={line.quantity >= MAX_QUANTITY} onClick={() => onQuantity(line.quantity + 1)} className="h-11 w-11 rounded-full border border-white/20 text-lg disabled:opacity-40">+</button></div>
          <button type="button" onClick={onEdit} className="text-sm font-semibold text-amber-200 underline underline-offset-4">Edit</button>
          <button type="button" onClick={onRemove} className="text-sm font-semibold text-stone-400 underline underline-offset-4 hover:text-red-300">Remove</button>
        </div>
      </div>
    </div>
  </li>
}

export function CartPage() {
  const cart = useCart()
  const [quoteResult, setQuoteResult] = useState<{ key: string; value: CartQuote } | null>(null)
  const [quoteFailure, setQuoteFailure] = useState<{ key: string; message: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [menuResult, setMenuResult] = useState<{ branchId: number; value: PublicMenu } | null>(null)
  const [editing, setEditing] = useState<{ line: CartLine; product: PublicProduct; categoryName: string } | null>(null)
  const [clearPrompt, setClearPrompt] = useState(false)
  const [notice, setNotice] = useState('')
  const branchId = cart.cart.branch?.id
  const signature = JSON.stringify(cart.cart.lines.map(({ id, productId, choiceIds, quantity, note }) => [id, productId, choiceIds, quantity, note]))
  const quoteKey = `${branchId ?? ''}:${signature}`
  const quote = quoteResult?.key === quoteKey ? quoteResult.value : null
  const quoteError = quoteFailure?.key === quoteKey ? quoteFailure.message : ''
  const menu = menuResult?.branchId === branchId ? menuResult?.value ?? null : null

  useEffect(() => { document.title = 'Cart review | Sofra'; return () => { document.title = 'Sofra' } }, [])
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

  const available = useMemo(() => new Map(menu?.categories.flatMap((category) => category.products.map((product) => [product.id, { product, categoryName: category.name }] as const)) ?? []), [menu])
  if (!branchId || !cart.cart.lines.length || !cart.cart.branch) return <EmptyCart />

  const branch = cart.cart.branch
  const byId = new Map(quote?.lines.map((line) => [line.id, line]) ?? [])
  const changed = quote?.lines.filter((line) => line.valid && line.unit_price_cents !== cart.cart.lines.find((saved) => saved.id === line.id)?.snapshot.unitCents) ?? []
  const reviewed = Boolean(quote?.valid && !changed.length && !checking && !quoteError)
  const acknowledge = () => { if (!quote?.valid) return; cart.acknowledgePrices(Object.fromEntries(quote.lines.filter((line) => line.unit_price_cents !== null).map((line) => [line.id, line.unit_price_cents as number]))) }

  return <main id="public-main" className="mx-auto w-full max-w-7xl flex-1 px-5 pb-24 pt-10 sm:px-8 sm:pt-14">
    <Link to={`/menu/${branch.id}`} className="text-sm font-semibold text-amber-200 underline underline-offset-4">← Back to {branch.name} menu</Link>
    <div className="mt-8 max-w-3xl"><p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-300">Pickup from {branch.restaurantName}</p><h1 className="mt-3 font-display text-5xl text-stone-50 sm:text-6xl">Your cart</h1><p className="mt-3 text-stone-400">Review dishes from {branch.name}. No order will be placed on this page.</p></div>
    {notice && <p className="mt-6 text-sm text-amber-200" role="status">{notice}</p>}
    {checking && <p className="mt-6 text-sm text-stone-400" role="status">Checking current menu prices and availability…</p>}
    {quoteError && <div className="mt-6 rounded-2xl border border-red-300/25 p-4 text-sm text-red-200" role="alert"><p>{quoteError}</p><button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-3 font-semibold underline">Try again</button></div>}
    <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
      <section aria-label="Cart items"><ul>{cart.cart.lines.map((line) => <CartLineView key={line.id} line={line} quote={byId.get(line.id)}
        onQuantity={(quantity) => { cart.setQuantity(line.id, quantity); setNotice('') }}
        onEdit={() => { const found = available.get(line.productId); if (found) setEditing({ line, ...found }); else setNotice('This dish is unavailable in the public menu. Remove it to continue.') }}
        onRemove={() => { cart.remove(line.id); setNotice('Item removed.') }} />)}</ul>
        <div className="mt-5 border-t border-white/10 pt-5">{clearPrompt ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm"><span>Remove every item from this cart?</span><button type="button" onClick={() => setClearPrompt(false)} className="min-h-11 rounded-full border border-white/20 px-4 py-2">Keep cart</button><button type="button" onClick={() => { cart.clear(); setClearPrompt(false) }} className="min-h-11 rounded-full border border-red-300/40 px-4 py-2 text-red-200">Clear cart</button></div> : <button type="button" onClick={() => setClearPrompt(true)} className="text-sm text-stone-400 underline underline-offset-4 hover:text-red-300">Clear cart</button>}</div>
      </section>
      <aside aria-label="Cart summary"><div className="rounded-2xl border border-white/10 bg-white/[0.035] p-6 lg:sticky lg:top-8"><h2 className="font-display text-2xl text-stone-100">Cart review</h2>
        <p className="mt-4 text-sm text-stone-400">{cart.count} {cart.count === 1 ? 'item' : 'items'} · {branch.name}</p>
        <div className="mt-6 flex items-baseline justify-between border-t border-white/10 pt-5"><span className="text-stone-300">Subtotal</span><strong className="text-2xl tabular-nums text-stone-50">{quote?.valid && quote.subtotal_cents !== null && !checking ? euro(quote.subtotal_cents) : '—'}</strong></div>
        <p className="mt-3 text-xs leading-5 text-stone-400">Current menu quote only. Pickup time and any later charges are not calculated. Prices and eligibility will be rechecked when ordering is implemented.</p>
        {quote && !quote.valid && <p className="mt-5 text-sm text-red-200" role="alert">Some items need attention. Edit or remove the affected lines before review is complete.</p>}
        {changed.length > 0 && <div className="mt-5"><p className="text-sm text-amber-200">Menu prices changed since these items were added.</p><button type="button" onClick={acknowledge} className="mt-3 w-full rounded-full bg-amber-300 px-4 py-3 font-semibold text-stone-950 hover:bg-amber-200">Acknowledge updated prices</button></div>}
        {reviewed && <p className="mt-5 border-t border-white/10 pt-5 text-sm font-semibold text-amber-200" role="status">Cart review complete — ordering is coming next.</p>}
        <Link to={`/menu/${branch.id}`} className="mt-6 inline-block text-sm font-semibold text-stone-300 underline underline-offset-4 hover:text-amber-200">Add more dishes</Link>
      </div></aside>
    </div>
    {editing && <ProductDetailDialog key={editing.line.id} product={editing.product} categoryName={editing.categoryName} restaurantName={branch.restaurantName} branch={branch} initialLine={editing.line} onDismiss={() => setEditing(null)} onSaved={(message) => setNotice(message)} />}
  </main>
}
