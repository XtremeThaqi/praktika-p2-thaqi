import { request } from './api'

export type Category = { id: number; name: string; slug: string; description: string | null; sort_order: number; is_active: boolean; products_count: number }
export type Station = { id: number; name: string; slug: string; sort_order: number; is_active: boolean; products_count: number }
export type Choice = { id: number; name: string; slug: string; price_delta_cents: number; sort_order: number; is_available: boolean }
export type Group = { id: number; name: string; slug: string; description: string | null; sort_order: number; is_active: boolean; choices: Choice[] }
export type Assignment = { id: number; name: string; min_selections: number; max_selections: number; sort_order: number }
export type Product = { id: number; name: string; slug: string; description: string | null; ingredients: string | null; allergens: string | null; menu_category_id: number; station_id: number | null; price_cents: number; prep_minutes: number; sort_order: number; is_available: boolean; image_url: string | null; groups: Assignment[]; category: { id: number; name: string; is_active: boolean }; station: { id: number; name: string; is_active: boolean } | null }
type K = 'categories' | 'stations' | 'option-groups' | 'products'
type MenuEntity = Category | Station | Group | Product
type Page<T> = { data: T[]; meta: { total: number; current_page: number; last_page: number } }
const path = (branch: number, suffix: string) => `/api/manage/branches/${branch}/menu/${suffix}`
const data = async <T>(url: string, options: RequestInit = {}): Promise<T> => (await request<{ data: T }>(url, options)).data

export const menu = {
  list: <T extends MenuEntity>(branch: number, type: K, query = '') => request<Page<T>>(path(branch, `${type}${query ? `?${query}` : ''}`)),
  all: async <T extends MenuEntity>(branch: number, type: K): Promise<T[]> => {
    const items: T[] = []
    let page = 1
    let lastPage: number
    do {
      const result = await request<Page<T>>(path(branch, `${type}?page=${page}`))
      items.push(...result.data)
      lastPage = result.meta.last_page
      page += 1
    } while (page <= lastPage)
    return items
  },
  create: <T extends MenuEntity>(branch: number, type: K, body: object) => data<T>(path(branch, type), { method: 'POST', body: JSON.stringify(body) }),
  update: <T extends MenuEntity>(branch: number, type: K, id: number, body: object) => data<T>(path(branch, `${type}/${id}`), { method: 'PATCH', body: JSON.stringify(body) }),
  choice: (branch: number, group: number, body: object, id?: number) => data<Choice>(path(branch, `option-groups/${group}/choices${id ? `/${id}` : ''}`), { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) }),
  assignments: (branch: number, product: number, groups: Omit<Assignment, 'name'>[]) => data<Assignment[]>(path(branch, `products/${product}/groups`), { method: 'PUT', body: JSON.stringify({ groups }) }),
  image: (branch: number, product: number, file: File) => { const body = new FormData(); body.append('image', file); return data<Product>(path(branch, `products/${product}/image`), { method: 'POST', body }) },
  removeImage: (branch: number, product: number) => data<Product>(path(branch, `products/${product}/image`), { method: 'DELETE' }),
}

export function cents(input: string, signed = false): number {
  if (!(signed ? /^-?\d{1,7}(?:\.\d{1,2})?$/ : /^\d{1,7}(?:\.\d{1,2})?$/).test(input.trim())) throw new Error('Enter euros with at most two decimal places.')
  const negative = input.startsWith('-')
  const [euros, fraction = ''] = input.replace('-', '').split('.')
  const value = Number(euros) * 100 + Number(fraction.padEnd(2, '0'))
  if (value > 1000000) throw new Error('Price exceeds the €10,000 limit.')
  return negative ? -value : value
}
export const euros = (value: number) => (value / 100).toFixed(2)
