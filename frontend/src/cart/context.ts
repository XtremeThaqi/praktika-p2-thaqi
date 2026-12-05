import { createContext, useContext } from 'react'
import type { CartBranch, CartLine, CartState } from '../lib/cart-domain'

export type CartApi = {
  cart: CartState
  count: number
  add: (branch: CartBranch, line: CartLine) => 'added' | 'branch_conflict'
  replaceAndAdd: (branch: CartBranch, line: CartLine) => void
  edit: (id: string, line: CartLine) => void
  setQuantity: (id: string, quantity: number) => void
  remove: (id: string) => void
  /** Undo a removal. Returns false when the line can no longer be put back. */
  restore: (branch: CartBranch, line: CartLine, index: number) => boolean
  clear: () => void
  acknowledgePrices: (prices: Record<string, number>) => void
}

export const CartContext = createContext<CartApi | null>(null)

export function useCart(): CartApi {
  const cart = useContext(CartContext)
  if (!cart) throw new Error('CartProvider is missing.')
  return cart
}
