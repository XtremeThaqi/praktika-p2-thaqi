import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useCart } from '../cart/context'
import { MAX_QUANTITY, makeLine, validateSelection, type CartBranch, type CartLine } from '../lib/cart-domain'
import { defaultChoiceIds, priceBreakdown, selectionExtrasCents, toggleChoiceSelection } from '../lib/menu-selection'
import { euro, groupRule, priceDelta, type PublicGroup, type PublicProduct } from '../lib/public-menu'
import { ProductMedia } from './ProductMedia'
import { buttonStyles } from './ui/buttonStyles'

type Props = { product: PublicProduct; categoryName: string; restaurantName: string; branch: CartBranch; initialLine?: CartLine; onDismiss: () => void; onSaved?: (message: string) => void }

export function ProductDetailDialog({ product, categoryName, restaurantName, branch, initialLine, onDismiss, onSaved }: Props) {
  const cart = useCart()
  const [selected, setSelected] = useState<number[]>(() => initialLine
    ? initialLine.choiceIds.filter((id) => product.groups.some((group) => group.choices.some((choice) => choice.id === id)))
    // A new dish starts on the free choice of each required single-choice group.
    : defaultChoiceIds(product))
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
  const breakdown = priceBreakdown(product.price_cents, extras, quantity, euro)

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
    className="m-auto flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-3xl flex-col overflow-hidden rounded-sofra-lg border border-sofra-line bg-sofra-paper p-0 text-sofra-ink shadow-sofra-lg backdrop:bg-sofra-ink/70">
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <div className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-sofra-line bg-sofra-paper px-5 py-3 sm:px-8">
        <p className="truncate text-sm text-sofra-muted">{categoryName}</p>
        <button ref={closeRef} type="button" onClick={onDismiss} aria-label="Close dish details" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-sofra border border-sofra-line-strong px-3 text-sm font-semibold text-sofra-teal transition-colors duration-200 hover:border-sofra-teal">
          <span className="hidden sm:inline">Close</span>
          <span aria-hidden="true" className="text-base leading-none">×</span>
        </button>
      </div>
      {product.image_url && <div className="aspect-[16/9] overflow-hidden border-b border-sofra-line bg-sofra-sand"><ProductMedia imageUrl={product.image_url} name={product.name} eager className="h-full w-full object-cover" /></div>}
      <div className="p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="break-words font-display text-4xl leading-tight text-sofra-teal">{product.name}</h2>
            <p className="mt-2 text-sm text-sofra-muted">{restaurantName} · {euro(product.price_cents)} base price</p>
          </div>
          {product.prep_minutes > 0 && <div className="shrink-0 rounded-sofra-sm border border-sofra-line px-3 py-2 text-right">
            <p className="text-xs text-sofra-muted">Preparation</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-sofra-ink">About {product.prep_minutes} min</p>
          </div>}
        </div>
        {product.description && <p id={descriptionId} className="mt-5 whitespace-pre-line text-sm leading-7 text-sofra-muted">{product.description}</p>}
        {(product.ingredients || product.allergens) && <div className="mt-6 grid gap-5 border-t border-sofra-line pt-5 sm:grid-cols-2">
          {product.ingredients && <section><h3 className="text-sm font-semibold text-sofra-ink">Ingredients</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-sofra-muted">{product.ingredients}</p></section>}
          {product.allergens && <section><h3 className="text-sm font-semibold text-sofra-ink">Declared allergens</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-sofra-muted">{product.allergens}</p></section>}
        </div>}
        {product.groups.map((group) => {
          const count = group.choices.filter((choice) => selectedSet.has(choice.id)).length
          const invalid = invalidGroup === group.id
          return <fieldset key={group.id} id={`${titleId}-group-${group.id}`} tabIndex={-1} className="mt-7 border-t border-sofra-line pt-6 outline-none focus-visible:ring-2 focus-visible:ring-sofra-paprika">
            <legend className="w-full">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-display text-xl leading-tight text-sofra-teal">{group.name}</span>
                <span className={`rounded-sofra-sm border px-2 py-0.5 text-xs font-semibold ${group.min_selections > 0 ? 'border-sofra-paprika/40 text-sofra-paprika-text' : 'border-sofra-line text-sofra-muted'}`}>{group.min_selections > 0 ? 'Required' : 'Optional'}</span>
              </span>
            </legend>
            {/* The error border marks the choices only, below the heading. */}
            <div className={invalid ? 'mt-1 border-l-2 border-sofra-error pl-4' : 'mt-1'}>
            <p className="text-sm text-sofra-muted">{groupRule(group)}</p>
            {group.description && <p className="mt-2 text-sm leading-6 text-sofra-muted">{group.description}</p>}
            <div className="mt-3 space-y-1.5">{group.choices.map((choice) => {
              const checked = selectedSet.has(choice.id)
              const disabled = !checked && count >= group.max_selections && group.max_selections > 1
              return <label key={choice.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-sofra-sm border px-3 py-2.5 text-sm transition-colors duration-200 ${checked ? 'border-sofra-paprika/40 bg-sofra-paprika/5' : 'border-transparent hover:bg-sofra-ivory'} ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}>
                <input type={group.max_selections === 1 ? 'radio' : 'checkbox'} name={group.max_selections === 1 ? `${titleId}-group-${group.id}` : undefined}
                  checked={checked} disabled={disabled}
                  onChange={() => toggle(group, choice.id)} aria-label={`${choice.name}, ${priceDelta(choice.price_delta_cents)}`} className="h-4 w-4 shrink-0 accent-sofra-paprika" />
                <span className="min-w-0 flex-1 text-sofra-ink">{choice.name}</span><span className="shrink-0 text-xs tabular-nums text-sofra-muted">{priceDelta(choice.price_delta_cents)}</span>
              </label>
            })}</div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-sofra-muted">
              <span aria-live="polite">{count} selected{group.max_selections > 1 ? ` of ${group.max_selections}` : ''}</span>
              {group.max_selections === 1 && group.min_selections === 0 && count > 0 && <button type="button" onClick={() => setSelected((current) => current.filter((id) => !group.choices.some((choice) => choice.id === id)))} className="inline-flex min-h-11 items-center text-sofra-teal underline underline-offset-4 hover:text-sofra-paprika-text">Clear selection</button>}
            </div>
            {invalid && <p role="alert" className="mt-2 text-sm text-sofra-error">Choose the required options in this group before adding the dish.</p>}
            </div>
          </fieldset>
        })}
        <label className="mt-7 block border-t border-sofra-line pt-6 text-sm font-semibold text-sofra-ink">Note for the kitchen <span className="font-normal text-sofra-muted">(optional, up to 500 characters)</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} className="sofra-field mt-2" />
        </label>
        <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs leading-5 text-sofra-muted"><span>The kitchen sees this note with your order.</span><span className="tabular-nums">{note.length}/500</span></p>
      </div>
    </div>
    <div className="shrink-0 border-t border-sofra-line bg-sofra-paper px-5 py-4 sm:px-8">
      {error && <p role="alert" className="mb-3 border-l-2 border-sofra-error pl-3 text-sm leading-6 text-sofra-error">{error}</p>}
      {selectionError && !error && <p className="mb-3 text-sm text-sofra-muted">{selectionError}</p>}
      {pendingLine ? <div role="alert" className="space-y-3"><p className="text-sm leading-6 text-sofra-ink">Pickup carts contain one branch. Replace the current cart to add this dish?</p>
        <div className="flex flex-col gap-2 sm:flex-row"><button ref={keepRef} type="button" onClick={() => { submittedRef.current = false; setPendingLine(null); addRef.current?.focus() }} className={buttonStyles({ variant: 'secondary' })}>Keep current cart</button><button type="button" onClick={replaceBranch} className={buttonStyles({ variant: 'primary' })}>Replace cart and continue</button></div></div>
        : <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-sofra-ink">Quantity</p>
            <div className="mt-1.5 flex items-center">
              <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Decrease quantity" className="h-11 w-11 rounded-l-sofra-sm border border-sofra-line-strong text-xl text-sofra-teal transition-colors duration-200 hover:border-sofra-teal disabled:opacity-40">−</button>
              <span className="flex h-11 min-w-12 items-center justify-center border-y border-sofra-line-strong px-2 text-sm font-semibold tabular-nums text-sofra-ink" aria-live="polite">{quantity}</span>
              <button type="button" onClick={() => setQuantity((value) => Math.min(MAX_QUANTITY, value + 1))} disabled={quantity >= MAX_QUANTITY} aria-label="Increase quantity" className="h-11 w-11 rounded-r-sofra-sm border border-sofra-line-strong text-xl text-sofra-teal transition-colors duration-200 hover:border-sofra-teal disabled:opacity-40">+</button>
            </div>
          </div>
          <div className="sm:text-right">
            {breakdown && <p className="text-xs tabular-nums text-sofra-muted">{breakdown}</p>}
            <button ref={addRef} type="button" aria-disabled={Boolean(selectionError)} onClick={save} className={buttonStyles({ variant: 'primary', className: 'mt-2 w-full tabular-nums sm:w-auto' })}>{initialLine ? 'Update cart' : 'Add to cart'} · {euro(Math.max(0, unit * quantity))}</button>
            <p className="mt-2 text-xs text-sofra-muted">You pay at pickup. No card details are taken now.</p>
          </div>
        </div>}
    </div>
  </dialog>
}
