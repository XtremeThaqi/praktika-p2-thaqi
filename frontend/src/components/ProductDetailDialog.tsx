import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { euro, groupRule, priceDelta, type PublicProduct } from '../lib/public-menu'
import { ProductMedia } from './ProductMedia'

type Props = {
  product: PublicProduct
  categoryName: string
  restaurantName: string
  onDismiss: () => void
}

export function ProductDetailDialog({ product, categoryName, restaurantName, onDismiss }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    closeRef.current?.focus()

    return () => {
      if (dialog?.open) dialog.close()
      document.body.style.overflow = previousOverflow
      queueMicrotask(() => {
        if (opener?.isConnected) opener.focus()
      })
    }
  }, [])

  function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])') ?? [])]
    if (!controls.length) {
      event.preventDefault()
      dialogRef.current?.focus()
      return
    }
    const first = controls[0]
    const last = controls[controls.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || !dialogRef.current?.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !dialogRef.current?.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={product.description ? descriptionId : undefined}
      aria-modal="true"
      onCancel={(event) => { event.preventDefault(); onDismiss() }}
      onKeyDown={keepFocusInside}
      className="relative m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#12100e] p-0 text-stone-100 shadow-2xl backdrop:bg-black/75"
    >
      <button ref={closeRef} type="button" onClick={onDismiss} aria-label="Close dish details" className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-xl text-stone-200 backdrop-blur transition hover:bg-black/75 hover:text-white">×</button>
      <div className="max-h-[90dvh] overflow-y-auto overscroll-contain">
        {product.image_url && <div className="relative aspect-[16/9] overflow-hidden border-b border-white/10 bg-stone-900">
          <ProductMedia imageUrl={product.image_url} name={product.name} eager className="h-full w-full object-cover" />
        </div>}
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-6 pr-8">
            <div className="min-w-0">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.28em] text-amber-300/85">{categoryName}</p>
              <h2 id={titleId} className="mt-2 break-words font-display text-4xl leading-tight text-stone-50">{product.name}</h2>
              <p className="mt-2 text-sm text-stone-400">{restaurantName}</p>
            </div>
            <p className="shrink-0 pt-1 text-lg font-semibold tabular-nums text-amber-200">{euro(product.price_cents)}</p>
          </div>

          {product.description && <p id={descriptionId} className="mt-6 whitespace-pre-line text-sm leading-7 text-stone-400">{product.description}</p>}

          {(product.ingredients || product.allergens) && <div className="mt-7 grid gap-4 sm:grid-cols-2">
            {product.ingredients && <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-stone-400">Ingredients</h3>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-stone-300">{product.ingredients}</p>
            </section>}
            {product.allergens && <section className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.04] p-4">
              <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-amber-300/80">Allergens</h3>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-stone-300">{product.allergens}</p>
            </section>}
          </div>}

          {product.prep_minutes > 0 && <p className="mt-5 text-sm text-stone-400">Typical preparation: about {product.prep_minutes} {product.prep_minutes === 1 ? 'minute' : 'minutes'}.</p>}

          {product.groups.length > 0 && <section className="mt-8 border-t border-white/10 pt-6" aria-labelledby={`${titleId}-choices`}>
            <h3 id={`${titleId}-choices`} className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-stone-400">Choices for this dish</h3>
            <div className="mt-4 space-y-4">
              {product.groups.map((group) => <div key={group.id} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="font-semibold text-stone-100">{group.name}</h4>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-amber-300/75">{groupRule(group)}</p>
                </div>
                {group.description && <p className="mt-1 text-sm leading-6 text-stone-400">{group.description}</p>}
                <ul className="mt-3 divide-y divide-white/5">
                  {group.choices.map((choice) => <li key={choice.id} className="flex justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0 text-stone-300">{choice.name}</span>
                    <span className="shrink-0 tabular-nums text-stone-400">{priceDelta(choice.price_delta_cents)}</span>
                  </li>)}
                </ul>
              </div>)}
            </div>
          </section>}

          <button type="button" onClick={onDismiss} className="mt-8 w-full rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-stone-200 transition hover:border-amber-300/40 hover:text-amber-200 sm:w-auto">Close dish details</button>
        </div>
      </div>
    </dialog>
  )
}
