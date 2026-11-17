import { ensureCsrf, request } from './api'
import type { CartLine } from './cart-domain'

export type QuotedChoice = { id: number; name: string; price_delta_cents: number }
export type QuotedLine = {
  id: string
  product_id: number
  quantity: number
  valid: boolean
  reason: string | null
  name: string | null
  image_url: string | null
  choices: QuotedChoice[]
  unit_price_cents: number | null
  line_total_cents: number | null
}
export type CartQuote = {
  branch: { id: number; name: string; restaurant_name: string }
  lines: QuotedLine[]
  valid: boolean
  subtotal_cents: number | null
}

export async function quoteCart(branchId: number, lines: CartLine[], signal?: AbortSignal): Promise<CartQuote> {
  await ensureCsrf()
  if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
  const body = { lines: lines.map(({ id, productId, choiceIds, quantity, note }) => ({ id, product_id: productId, choice_ids: choiceIds, quantity, note })) }
  return (await request<{ data: CartQuote }>(`/api/public/branches/${branchId}/cart/quote`, { method: 'POST', body: JSON.stringify(body), signal })).data
}
