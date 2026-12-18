import { request } from './api'
import { euro } from './money'
import type { FilterOptions } from './discovery-filters'

export { euro } from './money'

/** One of the restaurant's public branches, for switching location on the menu. */
export type PublicBranchLink = {
  id: number
  name: string
  slug: string
  city: string
  /** null when the branch has no usable opening hours. */
  open_now: boolean | null
}

export type PublicRestaurant = {
  id: number
  name: string
  slug: string
  description: string | null
  /** The restaurant's public branches, sorted by name; includes the one being viewed. */
  branches?: PublicBranchLink[]
}

export type PublicBranchSummary = {
  id: number
  name: string
  slug: string
  address_line_1: string
  city: string
  restaurant: PublicRestaurant & { business_category?: { slug: string; name: string } | null }
  available_products_count: number
  /** A photo of one of its dishes for the card; null when none has a photo. */
  cover_image_url?: string | null
  /** The branch's own hours and timezone, so a card can say whether it is open. */
  timezone?: string
  opening_hours?: PublicOpeningHour[]
  /** The server's answer at request time; null when the hours are not known. */
  open_now?: boolean | null
}

export type PublicOpeningHour = {
  weekday: number
  opens_at: string
  closes_at: string
  closes_next_day: boolean
}

export type PublicChoice = {
  id: number
  name: string
  slug: string
  price_delta_cents: number
}

export type PublicGroup = {
  id: number
  name: string
  slug: string
  description: string | null
  min_selections: number
  max_selections: number
  choices: PublicChoice[]
}

export type PublicProduct = {
  id: number
  name: string
  slug: string
  description: string | null
  ingredients: string | null
  allergens: string | null
  price_cents: number
  prep_minutes: number
  image_url: string | null
  /** false: sold out. Listed and labelled, but it cannot be added to the cart. */
  is_available: boolean
  groups: PublicGroup[]
}

export type PublicCategory = {
  id: number
  name: string
  slug: string
  description: string | null
  products: PublicProduct[]
}

export type PublicMenu = {
  restaurant: PublicRestaurant
  branch: {
    id: number
    name: string
    slug: string
    address_line_1: string
    address_line_2: string | null
    city: string
    postal_code: string | null
    contact_phone: string | null
    timezone: string
    opening_hours: PublicOpeningHour[]
    /** Days ahead a pickup time can be booked. Optional: an older API leaves it out. */
    advance_booking_days?: number
  }
  categories: PublicCategory[]
}

export type PublicPage<T> = {
  data: T[]
  meta: { current_page: number; last_page: number; total: number }
}

/** A home page dish: one per branch from the page's first four, dishes with a photo first. */
export type PublicFeaturedDish = {
  branch_id: number
  category: { id: number; name: string }
  product: { id: number; name: string; price_cents: number; image_url: string | null }
}

/** The directory page also returns its filter options, and with featured=1 the featured dishes. */
export type PublicBranchPage = PublicPage<PublicBranchSummary> & {
  meta: PublicPage<PublicBranchSummary>['meta'] & { filters?: FilterOptions }
  featured?: PublicFeaturedDish[]
}

export const publicMenu = {
  branches: (query: URLSearchParams, signal?: AbortSignal) =>
    request<PublicBranchPage>(`/api/public/branches?${query.toString()}`, { signal }),
  menu: async (branchId: number, signal?: AbortSignal): Promise<PublicMenu> =>
    (await request<{ data: PublicMenu }>(`/api/public/branches/${branchId}/menu`, { signal })).data,
}

export function priceDelta(cents: number): string {
  if (cents === 0) return 'No extra charge'
  return `${cents > 0 ? '+' : '-'}${euro(Math.abs(cents))}`
}

export function groupRule(group: Pick<PublicGroup, 'min_selections' | 'max_selections'>): string {
  if (group.min_selections === 0 && group.max_selections === 1) return 'Optional · choose up to 1'
  if (group.min_selections === 0) return `Optional · choose up to ${group.max_selections}`
  if (group.min_selections === group.max_selections) return `Required · choose ${group.min_selections}`
  return `Required · choose ${group.min_selections}–${group.max_selections}`
}

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function weekdayName(weekday: number): string {
  return weekdays[weekday - 1] ?? `Day ${weekday}`
}

export function hourRange(hour: PublicOpeningHour): string {
  return `${hour.opens_at}–${hour.closes_at}${hour.closes_next_day ? ' next day' : ''}`
}

/** Sold out unless the API says otherwise: only an explicit false counts as sold out. */
export function isSoldOut(product: Pick<PublicProduct, 'is_available'>): boolean {
  return product.is_available === false
}

/** Dishes that can be ordered now; sold-out dishes are counted separately. */
export function dishCount(menu: PublicMenu): number {
  return menu.categories.reduce((total, category) => total + category.products.filter((product) => !isSoldOut(product)).length, 0)
}

export function soldOutCount(menu: PublicMenu): number {
  return menu.categories.reduce((total, category) => total + category.products.filter(isSoldOut).length, 0)
}

/** A dialable tel: value: digits and a leading plus only. */
export function phoneHref(phone: string): string {
  return phone.replace(/[^\d+]/g, '')
}
