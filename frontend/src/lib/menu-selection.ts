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

/**
 * A new dish starts with the first no-extra-charge choice picked in each
 * required single-choice group, so the common order needs no extra taps.
 * Groups with a charge on every choice, optional groups and multi-choice
 * groups are left for the customer to choose.
 */
export function defaultChoiceIds(product: Pick<PublicProduct, 'groups'>): number[] {
  return product.groups.flatMap((group) => {
    if (group.min_selections < 1 || group.max_selections !== 1) return []
    const free = group.choices.find((choice) => choice.price_delta_cents === 0)
    return free ? [free.id] : []
  })
}

/**
 * The line above the add button: "Base €8.00 + options €1.50", with "× 2"
 * when more than one is ordered. Null when there is nothing to break down.
 */
export function priceBreakdown(baseCents: number, extrasCents: number, quantity: number, format: (cents: number) => string): string | null {
  const times = quantity > 1 ? ` × ${quantity}` : ''
  if (extrasCents !== 0) {
    const parts = `Base ${format(baseCents)} + options ${format(extrasCents)}`
    return times ? `(${parts})${times}` : parts
  }
  return times ? `${format(baseCents)}${times}` : null
}

/** Sum of the selected choice deltas, independent of whether the draft is valid yet. */
export function selectionExtrasCents(product: PublicProduct, selected: number[]): number {
  const chosen = new Set(selected)
  return product.groups.reduce((total, group) =>
    total + group.choices.filter((choice) => chosen.has(choice.id)).reduce((sum, choice) => sum + choice.price_delta_cents, 0), 0)
}

/**
 * One wording for dish counts, so the menu's top line and each category agree:
 * "6 dishes" when nothing is sold out, otherwise "5 available · 1 sold out".
 */
export function dishCountLabel(available: number, soldOut: number): string {
  if (soldOut === 0) return `${available} ${available === 1 ? 'dish' : 'dishes'}`
  return `${available} available · ${soldOut} sold out`
}
