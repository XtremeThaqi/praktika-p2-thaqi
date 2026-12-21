/**
 * The restaurant directory's filters, kept in the URL so a filtered list can
 * be shared, bookmarked and restored with the back button.
 */

export type DiscoverySort = 'name' | 'dishes'

export type DiscoveryFilters = {
  search: string
  category: string
  city: string
  /** Only branches open at this moment, by their own hours. */
  openNow: boolean
  sort: DiscoverySort
  page: number
}

export type CategoryOption = { slug: string; name: string; count: number }
export type CityOption = { name: string; count: number }
export type FilterOptions = { categories: CategoryOption[]; cities: CityOption[] }

export const SORT_LABELS: Record<DiscoverySort, string> = { name: 'A–Z', dishes: 'Most dishes' }

const CATEGORY_PATTERN = /^[a-z0-9-]{1,120}$/

export const emptyFilters: DiscoveryFilters = { search: '', category: '', city: '', openNow: false, sort: 'name', page: 1 }

/** Reads filters from a URL, dropping anything the API would refuse. */
export function readFilters(params: URLSearchParams): DiscoveryFilters {
  const category = (params.get('category') ?? '').trim()
  const sort = params.get('sort')
  const page = Number(params.get('page'))
  return {
    search: (params.get('search') ?? '').trim().slice(0, 100),
    category: CATEGORY_PATTERN.test(category) ? category : '',
    city: (params.get('city') ?? '').trim().slice(0, 120),
    openNow: params.get('open_now') === '1',
    sort: sort === 'dishes' ? 'dishes' : 'name',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  }
}

/** The URL form: defaults are left out so a plain /menu stays plain. */
export function filtersToParams(filters: DiscoveryFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.search) params.set('search', filters.search)
  if (filters.category) params.set('category', filters.category)
  if (filters.city) params.set('city', filters.city)
  if (filters.openNow) params.set('open_now', '1')
  if (filters.sort !== 'name') params.set('sort', filters.sort)
  if (filters.page > 1) params.set('page', String(filters.page))
  return params
}

/** The API request for one page of results. */
export function filtersToApiParams(filters: DiscoveryFilters, perPage: number): URLSearchParams {
  const params = filtersToParams(filters)
  params.set('page', String(filters.page))
  params.set('per_page', String(perPage))
  return params
}

/** Any filter other than the sort order is narrowing the list. */
export function hasNarrowingFilters(filters: DiscoveryFilters): boolean {
  return Boolean(filters.search || filters.category || filters.city || filters.openNow)
}

/** Applying a change always returns to the first page, unless the change is the page. */
export function withFilter(filters: DiscoveryFilters, change: Partial<DiscoveryFilters>): DiscoveryFilters {
  return { ...filters, page: 1, ...change }
}

/** "4 restaurants", "2 restaurants · Pizzeria in Ferizaj", "3 restaurants · open now for “garlic”". */
export function resultsLabel(total: number, filters: DiscoveryFilters, options: FilterOptions): string {
  const category = options.categories.find((option) => option.slug === filters.category)
  const noun = total === 1 ? 'restaurant' : 'restaurants'
  const parts = [`${total} ${noun}`]
  if (category) parts.push(category.name)
  if (filters.city) parts.push(`in ${filters.city}`)
  if (filters.openNow) parts.push(parts.length > 1 ? '· open now' : 'open now')
  const head = parts.length > 1 ? `${parts[0]} · ${parts.slice(1).join(' ')}` : parts[0]
  return filters.search ? `${head} for “${filters.search}”` : head
}

/** The empty state's explanation, naming exactly what is filtering the list: "No bakery in Ferizaj is taking orders right now." */
export function noResultsMessage(filters: DiscoveryFilters, options: FilterOptions): string {
  if (!hasNarrowingFilters(filters)) return 'Restaurants appear here once they have dishes available to order.'
  // A search that finds nothing says only that, so it never hints that a restaurant exists.
  if (filters.search) return `No results for “${filters.search}”. Try another word.`
  const category = options.categories.find((option) => option.slug === filters.category)?.name
  const noun = category ? category.toLowerCase() : 'restaurant'
  const where = filters.city ? ` in ${filters.city}` : ''
  if (filters.openNow) return `No ${noun}${where} is open right now.`
  return `No ${noun}${where} is taking orders right now.`
}

/** City choice is only worth showing when there is a choice, or one is already applied. */
export function showCityFilter(filters: DiscoveryFilters, options: FilterOptions): boolean {
  return options.cities.length > 1 || filters.city !== ''
}
