import type { PublicGroup, PublicProduct } from './public-menu'

type ChoiceGroup = Pick<PublicGroup, 'min_selections' | 'max_selections' | 'choices'>

/**
 * Apply the product dialog's choice-group rules to a draft selection.
 * Single-choice required groups keep one value; optional single groups can be
 * cleared; multi-choice groups stop at their maximum instead of replacing.
 */
export function toggleChoiceSelection(selected: number[], group: ChoiceGroup, choiceId: number): number[] {
  const inGroup = group.choices.map((choice) => choice.id)
  const currentGroup = selected.filter((id) => inGroup.includes(id))

  if (group.max_selections === 1) {
    if (currentGroup.includes(choiceId)) {
      return group.min_selections === 0 ? selected.filter((id) => !inGroup.includes(id)) : selected
    }
    return [...selected.filter((id) => !inGroup.includes(id)), choiceId]
  }

  if (currentGroup.includes(choiceId)) return selected.filter((id) => id !== choiceId)
  return currentGroup.length >= group.max_selections ? selected : [...selected, choiceId]
}

/** Sum of the selected choice deltas, independent of whether the draft is valid yet. */
export function selectionExtrasCents(product: PublicProduct, selected: number[]): number {
  const chosen = new Set(selected)
  return product.groups.reduce((total, group) =>
    total + group.choices.filter((choice) => chosen.has(choice.id)).reduce((sum, choice) => sum + choice.price_delta_cents, 0), 0)
}
