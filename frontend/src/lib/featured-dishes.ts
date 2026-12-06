// Picks the dishes the home page shows. No imports, so unit tests can load it.

type Product = { image_url: string | null; is_available?: boolean }
type Menu<P extends Product, C> = { categories: Array<C & { products: P[] }> }

export type Featured<B, C, P> = { branch: B; category: C; product: P }

/**
 * One dish per restaurant branch, at most `limit`. Each branch offers its first
 * available dish with a photo, else its first available dish. Dishes with a
 * photo come first, so the hero spotlight shows a real photo whenever one exists.
 */
export function featuredDishes<B, C, P extends Product>(
  menus: Array<{ branch: B; menu: Menu<P, C> }>,
  limit = 4,
): Array<Featured<B, C, P>> {
  const picks: Array<Featured<B, C, P>> = []
  for (const { branch, menu } of menus) {
    const entries = menu.categories
      .flatMap((category) => category.products.map((product) => ({ branch, category: category as C, product })))
      .filter((entry) => entry.product.is_available !== false)
    const pick = entries.find((entry) => entry.product.image_url) ?? entries[0]
    if (pick) picks.push(pick)
    if (picks.length === limit) break
  }
  // A stable sort keeps the branches' order within each group.
  return picks.sort((a, b) => Number(Boolean(b.product.image_url)) - Number(Boolean(a.product.image_url)))
}
