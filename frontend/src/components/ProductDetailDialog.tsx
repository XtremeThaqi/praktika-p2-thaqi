import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useCart } from '../cart/context'
import { MAX_QUANTITY, makeLine, validateSelection, type CartBranch, type CartLine } from '../lib/cart-domain'
import { selectionExtrasCents, toggleChoiceSelection } from '../lib/menu-selection'
import { euro, groupRule, priceDelta, type PublicGroup, type PublicProduct } from '../lib/public-menu'
import { ProductMedia } from './ProductMedia'

type Props = { product: PublicProduct; categoryName: string; restaurantName: string; branch: CartBranch; initialLine?: CartLine; onDismiss: () => void; onSaved?: (message: string) => void }

export function ProductDetailDialog({ product, categoryName, restaurantName, branch, initialLine, onDismiss, onSaved }: Props) {
  const cart = useCart()
  const [selected, setSelected] = useState<number[]>(() => initialLine?.choiceIds.filter((id) => product.groups.some((group) => group.choices.some((choice) => choice.id === id))) ?? [])
  const [quantity, setQuantity] = useState(initialLine?.quantity ?? 1)
  const [note, setNote] = useState(initialLine?.note ?? '')
  const [error, setError] = useState('')
  const [invalidGroup, setInvalidGroup] = useState<number | null>(null)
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
  const extras = selectionExtrasCents(product, selected)
  const unit = product.price_cents + extras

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
    setInvalidGroup(null)
    setSelected((current) => toggleChoiceSelection(current, group, choiceId))
  }

  function finish(message: string) { onSaved?.(message); onDismiss() }
  function save() {
    if (submittedRef.current) return
    if (selectionError) {
      setError(selectionError)
      const group = product.groups.find((item) => item.choices.filter((choice) => selectedSet.has(choice.id)).length < item.min_selections)
      setInvalidGroup(group?.id ?? null)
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
    className="sofra-on-dark m-auto flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-3xl flex-col overflow-hidden rounded-sofra border border-sofra-ivory/15 bg-sofra-teal-deep p-0 text-sofra-ivory shadow-2xl backdrop:bg-black/75">
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <div className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-sofra-ivory/15 bg-sofra-teal-deep/95 px-5 py-3 backdrop-blur sm:px-8">
        <p className="sofra-eyebrow truncate text-sofra-ivory/50">{categoryName}</p>
        <button ref={closeRef} type="button" onClick={onDismiss} aria-label="Close dish details" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-sofra border border-sofra-ivory/20 px-3 text-xs font-semibold text-sofra-ivory transition-colors duration-200 hover:border-sofra-ivory/50">
          <span className="hidden sm:inline">Close</span>
          <span aria-hidden="true" className="text-base leading-none">×</span>
        </button>
      </div>
      {product.image_url && <div className="aspect-[16/9] overflow-hidden border-b border-sofra-ivory/15 bg-sofra-teal-deep"><ProductMedia imageUrl={product.image_url} name={product.name} eager className="h-full w-full object-cover" /></div>}
      <div className="p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="break-words font-display text-4xl leading-tight text-sofra-ivory">{product.name}</h2>
            <p className="mt-2 text-sm text-sofra-ivory/55">{restaurantName} · {euro(product.price_cents)} base price</p>
          </div>
          {product.prep_minutes > 0 && <div className="shrink-0 border border-sofra-ivory/15 px-3 py-2 text-right">
            <p className="sofra-eyebrow text-sofra-ivory/40">Preparation</p>
            <p className="mt-1 text-sm font-semibold tabular-nums">About {product.prep_minutes} min</p>
          </div>}
        </div>
        {product.description && <p id={descriptionId} className="mt-5 whitespace-pre-line text-sm leading-7 text-sofra-ivory/75">{product.description}</p>}
        {(product.ingredients || product.allergens) && <div className="mt-6 grid gap-5 border-t border-sofra-ivory/15 pt-5 sm:grid-cols-2">
          {product.ingredients && <section><h3 className="sofra-eyebrow text-sofra-ivory/50">Ingredients</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-sofra-ivory/65">{product.ingredients}</p></section>}
          {product.allergens && <section><h3 className="sofra-eyebrow text-sofra-ivory/50">Declared allergens</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-sofra-ivory/65">{product.allergens}</p></section>}
        </div>}
        {product.groups.map((group) => {
          const count = group.choices.filter((choice) => selectedSet.has(choice.id)).length
          const invalid = invalidGroup === group.id
          return <fieldset key={group.id} id={`${titleId}-group-${group.id}`} tabIndex={-1} className={`mt-7 border-t pt-6 outline-none focus-visible:ring-2 focus-visible:ring-sofra-ivory ${invalid ? 'border-sofra-error-on-dark/60 border-l-2 pl-4' : 'border-sofra-ivory/15'}`}>
            <legend className="w-full">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-display text-xl leading-tight text-sofra-ivory">{group.name}</span>
                <span className={`border px-2 py-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.14em] ${group.min_selections > 0 ? 'border-sofra-ivory/25 text-sofra-ivory/65' : 'border-sofra-ivory/10 text-sofra-ivory/40'}`}>{group.min_selections > 0 ? 'Required' : 'Optional'}</span>
              </span>
            </legend>
            <p className="mt-1 text-sm text-sofra-ivory/55">{groupRule(group)}</p>
            {group.description && <p className="mt-2 text-sm leading-6 text-sofra-ivory/50">{group.description}</p>}
            <div className="mt-3 space-y-1.5">{group.choices.map((choice) => {
              const checked = selectedSet.has(choice.id)
              const disabled = !checked && count >= group.max_selections && group.max_selections > 1
              return <label key={choice.id} className={`flex min-h-12 cursor-pointer items-center gap-3 border px-3 py-2.5 text-sm transition-colors duration-200 ${checked ? 'border-sofra-ivory/30 bg-white/[0.07]' : 'border-transparent hover:bg-white/[0.04]'} ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}>
                <input type={group.max_selections === 1 ? 'radio' : 'checkbox'} name={group.max_selections === 1 ? `${titleId}-group-${group.id}` : undefined}
                  checked={checked} disabled={disabled}
                  onChange={() => toggle(group, choice.id)} aria-label={`${choice.name}, ${priceDelta(choice.price_delta_cents)}`} className="h-4 w-4 shrink-0 accent-sofra-ivory" />
                <span className="min-w-0 flex-1 text-sofra-ivory/85">{choice.name}</span><span className="shrink-0 text-xs tabular-nums text-sofra-ivory/50">{priceDelta(choice.price_delta_cents)}</span>
              </label>
            })}</div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-sofra-ivory/40">
              <span aria-live="polite">{count} selected{group.max_selections > 1 ? ` of ${group.max_selections}` : ''}</span>
              {group.max_selections === 1 && group.min_selections === 0 && count > 0 && <button type="button" onClick={() => setSelected((current) => current.filter((id) => !group.choices.some((choice) => choice.id === id)))} className="inline-flex min-h-11 items-center text-sofra-ivory/65 underline underline-offset-4 hover:text-sofra-ivory">Clear selection</button>}
            </div>
            {invalid && <p role="alert" className="mt-2 border-l-2 border-sofra-error-on-dark pl-3 text-sm text-sofra-error-on-dark">Choose the required options in this group before adding the dish.</p>}
          </fieldset>
        })}
        <label className="mt-7 block border-t border-sofra-ivory/15 pt-6 text-sm font-semibold text-sofra-ivory/85">Note for the kitchen <span className="font-normal text-sofra-ivory/45">(optional, up to 500 characters)</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} className="mt-2 block w-full rounded-sofra border border-sofra-ivory/20 bg-white/[0.04] px-3 py-3 text-sofra-ivory outline-none focus:border-sofra-ivory" />
        </label>
        <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs leading-5 text-sofra-ivory/45"><span>Notes are requests; the branch confirms them when ordering becomes available.</span><span className="tabular-nums">{note.length}/500</span></p>
      </div>
    </div>
    <div className="shrink-0 border-t border-sofra-ivory/15 bg-sofra-teal-deep px-5 py-4 sm:px-8">
      {error && <p role="alert" className="mb-3 border-l-2 border-sofra-error-on-dark pl-3 text-sm leading-6 text-sofra-error-on-dark">{error}</p>}
      {selectionError && !error && <p className="mb-3 text-sm text-sofra-ivory/65">{selectionError}</p>}
      {pendingLine ? <div role="alert" className="space-y-3"><p className="text-sm leading-6 text-sofra-ivory/85">Pickup carts contain one branch. Replace the current cart to add this dish?</p>
        <div className="flex flex-col gap-2 sm:flex-row"><button ref={keepRef} type="button" onClick={() => { submittedRef.current = false; setPendingLine(null); addRef.current?.focus() }} className="min-h-11 rounded-sofra border border-sofra-ivory/25 px-5 py-3 text-sm font-semibold">Keep current cart</button><button type="button" onClick={replaceBranch} className="min-h-11 rounded-sofra bg-sofra-ivory px-5 py-3 text-sm font-semibold text-sofra-teal">Replace cart and continue</button></div></div>
        : <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="sofra-eyebrow text-sofra-ivory/45">Quantity</p>
            <div className="mt-1.5 flex items-center">
              <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Decrease quantity" className="h-11 w-11 border border-sofra-ivory/25 text-xl transition-colors duration-200 hover:border-sofra-ivory/55 disabled:opacity-40">−</button>
              <span className="flex h-11 min-w-12 items-center justify-center border-y border-sofra-ivory/25 px-2 text-sm font-semibold tabular-nums" aria-live="polite">{quantity}</span>
              <button type="button" onClick={() => setQuantity((value) => Math.min(MAX_QUANTITY, value + 1))} disabled={quantity >= MAX_QUANTITY} aria-label="Increase quantity" className="h-11 w-11 border border-sofra-ivory/25 text-xl transition-colors duration-200 hover:border-sofra-ivory/55 disabled:opacity-40">+</button>
            </div>
          </div>
          <div className="sm:text-right">
            {extras !== 0 && <p className="text-xs tabular-nums text-sofra-ivory/50">Base {euro(product.price_cents)} + options {euro(extras)}</p>}
            <button ref={addRef} type="button" aria-disabled={Boolean(selectionError)} onClick={save} className="mt-2 min-h-12 w-full rounded-sofra bg-sofra-ivory px-6 py-3 text-sm font-semibold tabular-nums text-sofra-teal transition-colors duration-200 hover:bg-sofra-ivory-deep aria-disabled:cursor-not-allowed aria-disabled:opacity-70 sm:w-auto">{initialLine ? 'Update cart' : 'Add to cart'} · {euro(Math.max(0, unit * quantity))}</button>
            <p className="mt-2 text-xs text-sofra-ivory/45">You pay at pickup. No card details are taken now.</p>
          </div>
        </div>}
    </div>
  </dialog>
}
