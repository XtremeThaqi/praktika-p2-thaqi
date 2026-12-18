import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultChoiceIds, dishCountLabel, priceBreakdown } from '../src/lib/menu-selection.ts'

const choice = (id, price_delta_cents = 0) => ({ id, name: `Choice ${id}`, slug: `choice-${id}`, price_delta_cents })
const group = (id, min_selections, max_selections, choices) => ({ id, name: `Group ${id}`, slug: `group-${id}`, description: null, min_selections, max_selections, choices })

test('a new dish starts on the first free choice of each required single-choice group', () => {
  const product = {
    groups: [
      group(1, 1, 1, [choice(10, 150), choice(11), choice(12)]), // required, first free is 11
      group(2, 1, 1, [choice(20, 100), choice(21, 200)]), // required, but every choice costs extra
      group(3, 0, 1, [choice(30), choice(31)]), // optional
      group(4, 1, 3, [choice(40), choice(41)]), // several may be chosen
      group(5, 1, 1, [choice(50), choice(51)]),
    ],
  }
  assert.deepEqual(defaultChoiceIds(product), [11, 50])
  assert.deepEqual(defaultChoiceIds({ groups: [] }), [])
})

test('the price breakdown shows × N only when more than one is ordered', () => {
  const euro = (cents) => `€${(cents / 100).toFixed(2)}`
  assert.equal(priceBreakdown(800, 150, 1, euro), 'Base €8.00 + options €1.50')
  assert.equal(priceBreakdown(800, 150, 3, euro), '(Base €8.00 + options €1.50) × 3')
  assert.equal(priceBreakdown(800, 0, 2, euro), '€8.00 × 2')
  assert.equal(priceBreakdown(800, 0, 1, euro), null)
})

test('dish counts use one wording for the menu and each category', () => {
  assert.equal(dishCountLabel(5, 1), '5 available · 1 sold out')
  assert.equal(dishCountLabel(0, 2), '0 available · 2 sold out')
  assert.equal(dishCountLabel(6, 0), '6 dishes')
  assert.equal(dishCountLabel(1, 0), '1 dish')
})
