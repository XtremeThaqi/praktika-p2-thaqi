import type { PublicProduct } from './public-menu.ts'

export const CART_VERSION = 1
export const MAX_QUANTITY = 20
export const MAX_LINES = 20
export const MAX_CHOICES = 60
export const CART_STORAGE_KEY = 'sofra.cart.v1'

export type CartBranch = { id: number; name: string; restaurantName: string }
export type CartLine = {
  id: string
  branchId: number
  productId: number
  choiceIds: number[]
  quantity: number
  note: string
  snapshot: { name: string; choiceNames: string[]; imageUrl: string | null; unitCents: number }
}
export type CartState = { version: 1; branch: CartBranch | null; lines: CartLine[] }
export const emptyCart = (): CartState => ({ version: CART_VERSION, branch: null, lines: [] })

const validId = (id: number) => Number.isSafeInteger(id) && id > 0
const validQuantity = (value: number) => Number.isInteger(value) && value >= 1 && value <= MAX_QUANTITY

export function canonicalChoices(ids: number[]): number[] {
  if (!Array.isArray(ids) || ids.length > MAX_CHOICES || ids.some((id) => !validId(id)) || new Set(ids).size !== ids.length) {
    throw new Error('Choose each available option only once.')
  }
  return [...ids].sort((a, b) => a - b)
}

export function validateSelection(product: PublicProduct, ids: number[]): string | null {
  let selected: number[]
  try { selected = canonicalChoices(ids) } catch (error) { return (error as Error).message }
  const remaining = new Set(selected)
  let total = product.price_cents
  for (const group of product.groups) {
    const choices = group.choices.filter((choice) => remaining.has(choice.id))
    if (choices.length < group.min_selections) return `Choose at least ${group.min_selections} from ${group.name}.`
    if (choices.length > group.max_selections) return `Choose no more than ${group.max_selections} from ${group.name}.`
    for (const choice of choices) {
      remaining.delete(choice.id)
      total += choice.price_delta_cents
    }
  }
  if (remaining.size) return 'An option is no longer available for this dish.'
  if (!Number.isSafeInteger(total) || total < 0 || total > 2_147_483_647) return 'This configuration has an invalid price.'
  return null
}

export function unitCents(product: PublicProduct, ids: number[]): number {
  const error = validateSelection(product, ids)
  if (error) throw new Error(error)
  const selected = new Set(ids)
  return product.price_cents + product.groups.reduce((sum, group) =>
    sum + group.choices.filter((choice) => selected.has(choice.id)).reduce((subtotal, choice) => subtotal + choice.price_delta_cents, 0), 0)
}

export function makeLine(branchId: number, product: PublicProduct, ids: number[], quantity: number, note: string, id: string): CartLine {
  if (!validId(branchId) || !validId(product.id) || !validQuantity(quantity)) throw new Error('Choose a quantity from 1 to 20.')
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('Invalid cart line.')
  const trimmedNote = note.trim()
  if (trimmedNote.length > 500) throw new Error('Keep the note within 500 characters.')
  const choiceIds = canonicalChoices(ids)
  const selected = new Set(choiceIds)
  return {
    id, branchId, productId: product.id, choiceIds, quantity, note: trimmedNote,
    snapshot: {
      name: product.name,
      choiceNames: product.groups.flatMap((group) => group.choices.filter((choice) => selected.has(choice.id)).map((choice) => choice.name)),
      imageUrl: product.image_url,
      unitCents: unitCents(product, choiceIds),
    },
  }
}

const lineKey = (line: CartLine) => `${line.branchId}:${line.productId}:${line.choiceIds.join(',')}:${line.note}`

export function addLine(state: CartState, branch: CartBranch, line: CartLine, replace = false): CartState {
  if (line.branchId !== branch.id) throw new Error('This dish belongs to another branch.')
  if (state.branch && state.branch.id !== branch.id && !replace) throw new Error('branch_conflict')
  const lines = state.branch && state.branch.id !== branch.id ? [] : [...state.lines]
  const same = lines.findIndex((existing) => lineKey(existing) === lineKey(line))
  if (lines.some((existing, index) => existing.id === line.id && index !== same)) throw new Error('Duplicate cart line identifier.')
  if (same >= 0) {
    const quantity = lines[same].quantity + line.quantity
    if (!validQuantity(quantity)) throw new Error('A cart line can contain at most 20 items.')
    lines[same] = { ...lines[same], quantity }
  } else {
    if (lines.length >= MAX_LINES) throw new Error('A cart can contain at most 20 different items.')
    lines.push(line)
  }
  return { version: CART_VERSION, branch, lines }
}

export function updateQuantity(state: CartState, id: string, quantity: number): CartState {
  if (!validQuantity(quantity)) throw new Error('Choose a quantity from 1 to 20.')
  return { ...state, lines: state.lines.map((line) => line.id === id ? { ...line, quantity } : line) }
}

export function editLine(state: CartState, id: string, replacement: CartLine): CartState {
  const current = state.lines.find((line) => line.id === id)
  if (!current || !state.branch || replacement.branchId !== state.branch.id || replacement.productId !== current.productId) throw new Error('This cart line is no longer available.')
  const remaining = state.lines.filter((line) => line.id !== id)
  return addLine({ ...state, lines: remaining }, state.branch, { ...replacement, id })
}

export function removeLine(state: CartState, id: string): CartState {
  const lines = state.lines.filter((line) => line.id !== id)
  return { ...state, branch: lines.length ? state.branch : null, lines }
}

/**
 * Put back a line the customer just removed (undo). It returns to its old position;
 * if the same dish with the same options was added again meanwhile, the quantities
 * merge, exactly as adding it would.
 */
export function restoreLine(state: CartState, branch: CartBranch, line: CartLine, index: number): CartState {
  const restored = addLine(state, branch, line)
  const at = restored.lines.findIndex((existing) => existing.id === line.id)
  if (at < 0 || restored.lines.length === state.lines.length) return restored
  const lines = restored.lines.filter((existing) => existing.id !== line.id)
  lines.splice(Math.max(0, Math.min(index, lines.length)), 0, line)
  return { ...restored, lines }
}

export function itemCount(state: CartState): number { return state.lines.reduce((total, line) => total + line.quantity, 0) }
export function estimatedSubtotal(state: CartState): number { return state.lines.reduce((total, line) => total + line.snapshot.unitCents * line.quantity, 0) }

/**
 * A dish photo saved with a cart line is restored only when it is an uploaded
 * menu image for that same branch and dish (/storage/menus/{branch}/{product}/…),
 * so the cart keeps its photos while it is checked again but a value written
 * into storage can never point the page at an arbitrary address.
 */
export function restoredImageUrl(value: unknown, branchId: number, productId: number): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null
  let url: URL
  try { url = new URL(value) } catch { return null }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash) return null
  const match = /^\/storage\/menus\/(\d+)\/(\d+)\/[A-Za-z0-9_-]{1,100}\.(?:jpe?g|png|webp)$/.exec(url.pathname)
  return match && Number(match[1]) === branchId && Number(match[2]) === productId ? url.href : null
}

function restoredLine(value: unknown, branchId: number): CartLine | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const snapshot = row.snapshot
  if (!snapshot || typeof snapshot !== 'object') return null
  const view = snapshot as Record<string, unknown>
  if (typeof row.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(row.id)
    || row.branchId !== branchId || !validId(row.productId as number)
    || !validQuantity(row.quantity as number) || typeof row.note !== 'string' || row.note.length > 500
    || typeof view.name !== 'string' || view.name.length > 160
    || !Array.isArray(view.choiceNames) || view.choiceNames.length > MAX_CHOICES
    || view.choiceNames.some((name) => typeof name !== 'string' || name.length > 160)
    || !Number.isSafeInteger(view.unitCents) || (view.unitCents as number) < 0 || (view.unitCents as number) > 2_147_483_647
    || (view.imageUrl !== null && (typeof view.imageUrl !== 'string' || view.imageUrl.length > 2048))) return null
  try {
    return { id: row.id, branchId, productId: row.productId as number, choiceIds: canonicalChoices(row.choiceIds as number[]), quantity: row.quantity as number, note: row.note.trim(), snapshot: { name: view.name, choiceNames: view.choiceNames, imageUrl: restoredImageUrl(view.imageUrl, branchId, row.productId as number), unitCents: view.unitCents as number } }
  } catch { return null }
}

export function restoreCart(raw: string | null): CartState {
  if (!raw || raw.length > 32_768) return emptyCart()
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (parsed.version !== CART_VERSION || !parsed.branch || typeof parsed.branch !== 'object' || !Array.isArray(parsed.lines)) return emptyCart()
    const branch = parsed.branch as Record<string, unknown>
    if (!validId(branch.id as number) || typeof branch.name !== 'string' || branch.name.length > 160 || typeof branch.restaurantName !== 'string' || branch.restaurantName.length > 160) return emptyCart()
    const cleanBranch: CartBranch = { id: branch.id as number, name: branch.name, restaurantName: branch.restaurantName }
    let state = emptyCart()
    for (const value of parsed.lines.slice(0, MAX_LINES * 2)) {
      const line = restoredLine(value, cleanBranch.id)
      if (!line) continue
      try { state = addLine(state, cleanBranch, line) } catch { /* Discard overflow or conflicting duplicate. */ }
    }
    return state
  } catch { return emptyCart() }
}
