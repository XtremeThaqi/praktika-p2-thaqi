import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addLine, CART_STORAGE_KEY, editLine, emptyCart, itemCount, removeLine, restoreCart, restoreLine, updateQuantity,
  type CartBranch, type CartLine, type CartState,
} from '../lib/cart-domain'
import { CartContext } from './context'

function load(): CartState {
  try { return restoreCart(window.localStorage.getItem(CART_STORAGE_KEY)) }
  catch { return emptyCart() }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(load)
  const current = useRef(cart)

  function apply(change: (value: CartState) => CartState) {
    const next = change(current.current)
    current.current = next
    setCart(next)
  }

  useEffect(() => {
    try { window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)) }
    catch { /* Browsing still works when storage is unavailable. */ }
  }, [cart])

  const value = {
    cart,
    count: itemCount(cart),
    add(branch: CartBranch, line: CartLine): 'added' | 'branch_conflict' {
      if (current.current.branch && current.current.branch.id !== branch.id) return 'branch_conflict'
      apply((state) => addLine(state, branch, line))
      return 'added'
    },
    replaceAndAdd(branch: CartBranch, line: CartLine) { apply((state) => addLine(state, branch, line, true)) },
    edit(id: string, line: CartLine) { apply((state) => editLine(state, id, line)) },
    setQuantity(id: string, quantity: number) { apply((state) => updateQuantity(state, id, quantity)) },
    remove(id: string) { apply((state) => removeLine(state, id)) },
    restore(branch: CartBranch, line: CartLine, index: number): boolean {
      try { apply((state) => restoreLine(state, branch, line, index)); return true }
      catch { return false }
    },
    clear() { apply(() => emptyCart()) },
    acknowledgePrices(prices: Record<string, number>) {
      apply((state) => ({ ...state, lines: state.lines.map((line) => {
        const price = prices[line.id]
        return Number.isSafeInteger(price) && price >= 0 ? { ...line, snapshot: { ...line.snapshot, unitCents: price } } : line
      }) }))
    },
  }

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
