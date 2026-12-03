import type { PublicCategory } from './public-menu'

export type SectionPosition = { id: number; top: number }

/**
 * Resolve the category whose section currently sits at or above the sticky
 * navigation offset. Sections are compared by their measured viewport top so
 * the active item follows the document instead of raw scroll offsets.
 */
export function resolveActiveCategory(
  positions: SectionPosition[],
  offset: number,
  fallback: number | null = null,
): number | null {
  if (positions.length === 0) return fallback
  const sorted = [...positions].sort((left, right) => left.top - right.top)
  let active = sorted[0].id
  for (const position of sorted) {
    if (position.top > offset) break
    active = position.id
  }
  return active
}

/**
 * Map an in-page hash to the category that owns it. Product deep links resolve
 * to the section that contains the product, so the rail stays in sync even
 * when the browser lands on a dish rather than a heading.
 */
export function categoryIdFromHash(hash: string, categories: PublicCategory[]): number | null {
  if (!hash) return null
  let target: string
  try {
    target = decodeURIComponent(hash.slice(1))
  } catch {
    return null
  }
  if (!target) return null
  const category = categories.find((entry) =>
    target === `menu-category-${entry.id}` || entry.products.some((product) => target === `menu-product-${product.id}`),
  )
  return category?.id ?? null
}

/** Keep an active mobile category chip centred, clamped to the scroll origin. */
export function centeredScrollLeft(chipOffset: number, chipWidth: number, containerWidth: number): number {
  return Math.max(0, chipOffset - (containerWidth - chipWidth) / 2)
}

/** Extract the product id from a `#menu-product-<id>` deep link, if present. */
export function productIdFromHash(hash: string): number | null {
  if (!hash) return null
  let target: string
  try {
    target = decodeURIComponent(hash.slice(1))
  } catch {
    return null
  }
  const match = /^menu-product-(\d+)$/.exec(target)
  if (!match) return null
  const id = Number(match[1])
  return Number.isSafeInteger(id) && id > 0 ? id : null
}
