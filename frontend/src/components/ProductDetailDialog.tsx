import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useCart } from '../cart/context'
import { MAX_QUANTITY, makeLine, validateSelection, type CartBranch, type CartLine } from '../lib/cart-domain'
import { euro, priceDelta, type PublicGroup, type PublicProduct } from '../lib/public-menu'
import { ProductMedia } from './ProductMedia'

type Props = { product: PublicProduct; categoryName: string; restaurantName: string; branch: CartBranch; initialLine?: CartLine; onDismiss: () => void; onSaved?: (message: string) => void }

function instruction(group: PublicGroup): string {
  if (group.min_selections === 0 && group.max_selections === 1) return 'Optional · choose one'
  if (group.min_selections === 0) return `Choose up to ${group.max_selections}`
  if (group.min_selections === group.max_selections) return `Choose ${group.min_selections}`
  return `Choose between ${group.min_selections} and ${group.max_selections}`
}

export function ProductDetailDialog({ product, categoryName, restaurantName, branch, initialLine, onDismiss, onSaved }: Props) {
  const cart = useCart()
  const [selected, setSelected] = useState<number[]>(() => initialLine?.choiceIds.filter((id) => product.groups.some((group) => group.choices.some((choice) => choice.id === id))) ?? [])
  const [quantity, setQuantity] = useState(initialLine?.quantity ?? 1)
  const [note, setNote] = useState(initialLine?.note ?? '')
  const [error, setError] = useState('')
  const [pendingLine, setPendingLine] = useState<CartLine | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const submittedRef = useRef(false)
  const replacingRef = useRef(false)
  const titleId = useId()
  const descriptionId = useId()
  const selectionError = validateSelection(product, selected)
  const selectedSet = new Set(selected)
  const unit = product.price_cents + product.groups.reduce((sum, group) => sum + group.choices.filter((choice) => selectedSet.has(choice.id)).reduce((cost, choice) => cost + choice.price_delta_cents, 0), 0)

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    closeRef.current?.focus()
    return () => { if (dialog?.open) dialog.close(); document.body.style.overflow = previousOverflow; queueMicrotask(() => { if (opener?.isConnected) opener.focus() }) }
  }, [])
  useEffect(() => { if (pendingLine) keepRef.current?.focus() }, [pendingLine])

  function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)') ?? [])]
    if (!controls.length) { event.preventDefault(); dialogRef.current?.focus(); return }
    const first = controls[0]; const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  function toggle(group: PublicGroup, choiceId: number) {
    setError('')
    setSelected((current) => {
      const inGroup = group.choices.map((choice) => choice.id)
      const currentGroup = current.filter((id) => inGroup.includes(id))
      if (group.max_selections === 1) {
        if (currentGroup.includes(choiceId)) return group.min_selections === 0 ? current.filter((id) => !inGroup.includes(id)) : current
        return [...current.filter((id) => !inGroup.includes(id)), choiceId]
      }
      if (currentGroup.includes(choiceId)) return current.filter((id) => id !== choiceId)
      return currentGroup.length >= group.max_selections ? current : [...current, choiceId]
    })
  }

  function finish(message: string) { onSaved?.(message); onDismiss() }
  function save() {
    if (submittedRef.current) return
    if (selectionError) {
      setError(selectionError)
      const group = product.groups.find((item) => item.choices.filter((choice) => selectedSet.has(choice.id)).length < item.min_selections)
      if (group) document.getElementById(`${titleId}-group-${group.id}`)?.focus()
      return
    }
    submittedRef.current = true
    try {
      const line = makeLine(branch.id, product, selected, quantity, note, initialLine?.id ?? crypto.randomUUID())
      if (initialLine) { cart.edit(initialLine.id, line); finish('Cart item updated.'); return }
      if (cart.add(branch, line) === 'branch_conflict') { setPendingLine(line); return }
      finish('Added to cart.')
    } catch (cause) { submittedRef.current = false; setError(cause instanceof Error ? cause.message : 'Could not update the cart.') }
  }
  function replaceBranch() {
    if (!pendingLine || replacingRef.current) return
    replacingRef.current = true
    try { cart.replaceAndAdd(branch, pendingLine); finish('Cart replaced with this branch’s dish.') }
    catch (cause) { replacingRef.current = false; submittedRef.current = false; setError(cause instanceof Error ? cause.message : 'Could not replace the cart.') }
  }

  return <dialog ref={dialogRef} tabIndex={-1} aria-labelledby={titleId} aria-describedby={product.description ? descriptionId : undefined} aria-modal="true"
    onCancel={(event) => { event.preventDefault(); onDismiss() }} onKeyDown={keepFocusInside}
    className="m-auto flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl flex-col overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#12100e] p-0 text-stone-100 shadow-2xl backdrop:bg-black/75">
    <div className="relative min-h-0 overflow-y-auto overscroll-contain">
      <button ref={closeRef} type="button" onClick={onDismiss} aria-label="Close dish details" className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/70 text-xl text-stone-200 transition hover:text-white">×</button>
      {product.image_url && <div className="aspect-[16/9] overflow-hidden border-b border-white/10 bg-stone-900"><ProductMedia imageUrl={product.image_url} name={product.name} eager className="h-full w-full object-cover" /></div>}
      <div className="p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">{categoryName}</p>
        <h2 id={titleId} className="mt-2 pr-10 font-display text-4xl leading-tight text-stone-50">{product.name}</h2>
        <p className="mt-2 text-sm text-stone-400">{restaurantName} · {euro(product.price_cents)} base price</p>
        {product.description && <p id={descriptionId} className="mt-5 whitespace-pre-line text-sm leading-7 text-stone-300">{product.description}</p>}
        {(product.ingredients || product.allergens) && <div className="mt-6 grid gap-5 border-t border-white/10 pt-5 sm:grid-cols-2">
          {product.ingredients && <section><h3 className="text-xs font-semibold text-stone-300">Ingredients</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-stone-400">{product.ingredients}</p></section>}
          {product.allergens && <section><h3 className="text-xs font-semibold text-amber-200">Declared allergens</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-stone-400">{product.allergens}</p></section>}
        </div>}
        {product.prep_minutes > 0 && <p className="mt-5 text-sm text-stone-400">Typical preparation: about {product.prep_minutes} minutes.</p>}
        {product.groups.map((group) => {
          const count = group.choices.filter((choice) => selectedSet.has(choice.id)).length
          return <fieldset key={group.id} id={`${titleId}-group-${group.id}`} tabIndex={-1} className="mt-7 border-t border-white/10 pt-6 outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
            <legend className="font-semibold text-stone-100">{group.name}</legend>
            <p className="mt-1 text-sm text-stone-400">{instruction(group)}</p>
            {group.description && <p className="mt-2 text-sm text-stone-400">{group.description}</p>}
            <div className="mt-3 space-y-1">{group.choices.map((choice) => {
              const checked = selectedSet.has(choice.id)
              return <label key={choice.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-white/[0.04]">
                <input type={group.max_selections === 1 ? 'radio' : 'checkbox'} name={group.max_selections === 1 ? `${titleId}-group-${group.id}` : undefined}
                  checked={checked} disabled={!checked && count >= group.max_selections && group.max_selections > 1}
                  onChange={() => toggle(group, choice.id)} aria-label={`${choice.name}, ${priceDelta(choice.price_delta_cents)}`} className="h-4 w-4 accent-amber-300" />
                <span className="min-w-0 flex-1 text-stone-200">{choice.name}</span><span className="shrink-0 tabular-nums text-stone-400">{priceDelta(choice.price_delta_cents)}</span>
              </label>
            })}</div>
            {group.max_selections === 1 && group.min_selections === 0 && count > 0 && <button type="button" onClick={() => setSelected((current) => current.filter((id) => !group.choices.some((choice) => choice.id === id)))} className="mt-2 text-sm text-amber-200 underline">Clear selection</button>}
          </fieldset>
        })}
        <label className="mt-7 block border-t border-white/10 pt-6 text-sm font-semibold text-stone-200">Note for the kitchen <span className="font-normal text-stone-400">(optional, up to 500 characters)</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} className="mt-2 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-3 text-stone-100 outline-none focus:border-amber-300" />
        </label>
        <p className="mt-2 text-xs text-stone-400">Notes are requests; the branch confirms them when ordering becomes available.</p>
      </div>
    </div>
    <div className="shrink-0 border-t border-white/10 bg-[#12100e] px-6 py-4 sm:px-8">
      {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
      {selectionError && !error && <p className="mb-3 text-sm text-amber-200">{selectionError}</p>}
      {pendingLine ? <div role="alert" className="space-y-3"><p className="text-sm text-stone-200">Pickup carts contain one branch. Replace the current cart to add this dish?</p>
        <div className="flex flex-col gap-2 sm:flex-row"><button ref={keepRef} type="button" onClick={() => { submittedRef.current = false; setPendingLine(null); addRef.current?.focus() }} className="rounded-full border border-white/20 px-5 py-3 text-sm font-semibold">Keep current cart</button><button type="button" onClick={replaceBranch} className="rounded-full bg-amber-300 px-5 py-3 text-sm font-semibold text-stone-950">Replace cart and continue</button></div></div>
        : <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3"><span className="sr-only">Quantity</span><button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Decrease quantity" className="h-11 w-11 rounded-full border border-white/20 text-xl disabled:opacity-40">−</button><span className="min-w-7 text-center font-semibold tabular-nums" aria-live="polite">{quantity}</span><button type="button" onClick={() => setQuantity((value) => Math.min(MAX_QUANTITY, value + 1))} disabled={quantity >= MAX_QUANTITY} aria-label="Increase quantity" className="h-11 w-11 rounded-full border border-white/20 text-xl disabled:opacity-40">+</button></div>
          <button ref={addRef} type="button" aria-disabled={Boolean(selectionError)} onClick={save} className="min-h-12 rounded-full bg-amber-300 px-6 py-3 font-semibold tabular-nums text-stone-950 transition hover:bg-amber-200 aria-disabled:cursor-not-allowed aria-disabled:opacity-70">{initialLine ? 'Update cart' : 'Add to cart'} · {euro(Math.max(0, unit * quantity))}</button>
        </div>}
    </div>
  </dialog>
}
