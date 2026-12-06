// Pure helpers for the administrator's restaurant-type screen. No imports, so unit tests can load it.

export type AdminCategory = {
  id: number
  name: string
  slug: string
  description: string | null
  is_active: boolean
  restaurants_count: number
}

export type CategoryDraft = { name: string; slug: string; description: string }

/** A URL-safe slug from a name: lowercase letters, digits and single hyphens. Letters like ë and ç lose their marks. */
export function slugFromName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '')
}

/** Field errors for a draft, matching the API's rules. Empty when the draft can be sent. */
export function categoryDraftErrors(draft: CategoryDraft, others: AdminCategory[]): Partial<Record<keyof CategoryDraft, string>> {
  const errors: Partial<Record<keyof CategoryDraft, string>> = {}
  const name = draft.name.trim()
  const slug = draft.slug.trim()
  if (name.length < 2) errors.name = 'Enter a name of at least 2 characters.'
  else if (name.length > 160) errors.name = 'Keep the name to 160 characters.'
  else if (others.some((category) => category.name.toLowerCase() === name.toLowerCase())) errors.name = 'Another type already has this name.'
  if (!slug) errors.slug = 'Enter a web address name.'
  else if (slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.slug = 'Use lowercase letters, numbers and single hyphens, like grill-house.'
  else if (others.some((category) => category.slug === slug)) errors.slug = 'Another type already uses this web address name.'
  if (draft.description.trim().length > 500) errors.description = 'Keep the description to 500 characters.'
  return errors
}

export function restaurantsLabel(count: number): string {
  return count === 0 ? 'No restaurants' : `${count} ${count === 1 ? 'restaurant' : 'restaurants'}`
}

export function categoriesSummary(categories: AdminCategory[]): string {
  const active = categories.filter((category) => category.is_active).length
  const inactive = categories.length - active
  return `${active} active ${active === 1 ? 'type' : 'types'}${inactive ? ` · ${inactive} inactive` : ''}`
}
