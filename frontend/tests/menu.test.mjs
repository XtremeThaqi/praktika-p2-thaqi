import assert from 'node:assert/strict'
import test from 'node:test'
import { categoryIdFromHash, centeredScrollLeft, resolveActiveCategory } from '../src/lib/menu-navigation.ts'
import { groupStatus, selectionExtrasCents, toggleChoiceSelection } from '../src/lib/menu-selection.ts'
import { addLine, emptyCart, estimatedSubtotal, itemCount, makeLine, unitCents, validateSelection } from '../src/lib/cart-domain.ts'

const size = {
  id: 1,
  name: 'Size',
  min_selections: 1,
  max_selections: 1,
  choices: [
    { id: 11, name: 'Regular', price_delta_cents: 0 },
    { id: 12, name: 'Large', price_delta_cents: 250 },
  ],
}
const sauce = {
  id: 2,
  name: 'Sauce',
  min_selections: 0,
  max_selections: 1,
  choices: [
    { id: 21, name: 'Tahini', price_delta_cents: 100 },
    { id: 22, name: 'Yoghurt', price_delta_cents: 0 },
  ],
}
const extras = {
  id: 3,
  name: 'Extras',
  min_selections: 0,
  max_selections: 2,
  choices: [
    { id: 31, name: 'Cheese', price_delta_cents: 50 },
    { id: 32, name: 'Olives', price_delta_cents: 75 },
    { id: 33, name: 'Bread', price_delta_cents: 125 },
  ],
}

const products = {
  aubergine: { id: 100, name: 'Charred aubergine', price_cents: 1000, groups: [size, sauce, extras] },
  ragout: { id: 200, name: 'Lamb ragout', price_cents: 1480, groups: [] },
}

const categories = [
  { id: 10, name: 'Small plates', products: [products.aubergine] },
  { id: 20, name: 'Main plates', products: [products.ragout] },
]

test('maps category and product hashes to their owning category', () => {
  assert.equal(categoryIdFromHash('#menu-category-10', categories), 10)
  assert.equal(categoryIdFromHash('#menu-category-20', categories), 20)
  assert.equal(categoryIdFromHash('#menu-product-100', categories), 10)
  assert.equal(categoryIdFromHash('#menu-product-200', categories), 20)
  assert.equal(categoryIdFromHash('#menu-product-999', categories), null)
  assert.equal(categoryIdFromHash('#unknown', categories), null)
  assert.equal(categoryIdFromHash('#', categories), null)
  assert.equal(categoryIdFromHash('', categories), null)
  assert.equal(categoryIdFromHash('#%E0%A4%A', categories), null)
})

test('scrollspy chooses the last section at or above the sticky offset', () => {
  const positions = [
    { id: 30, top: 900 },
    { id: 10, top: 100 },
    { id: 20, top: 400 },
  ]

  assert.equal(resolveActiveCategory(positions, 160), 10)
  assert.equal(resolveActiveCategory(positions, 400), 20)
  assert.equal(resolveActiveCategory(positions, 401), 20)
  assert.equal(resolveActiveCategory(positions, 1200), 30)
  assert.equal(resolveActiveCategory(positions, -50), 10)
  assert.equal(resolveActiveCategory(positions, 0, 99), 10)
  assert.equal(resolveActiveCategory([], 160, 99), 99)
  assert.equal(resolveActiveCategory([], 160), null)
})

test('mobile category chips centre without scrolling past the origin', () => {
  assert.equal(centeredScrollLeft(400, 80, 300), 290)
  assert.equal(centeredScrollLeft(150, 80, 300), 40)
  assert.equal(centeredScrollLeft(20, 80, 300), 0)
})

test('choice toggling follows required, optional and maximum group rules', () => {
  assert.deepEqual(toggleChoiceSelection([], size, 11), [11])
  assert.deepEqual(toggleChoiceSelection([11], size, 12), [12])
  assert.deepEqual(toggleChoiceSelection([12], size, 12), [12])
  assert.deepEqual(toggleChoiceSelection([11], sauce, 21), [11, 21])
  assert.deepEqual(toggleChoiceSelection([11, 21], sauce, 21), [11])
  assert.deepEqual(toggleChoiceSelection([21], sauce, 22), [22])

  assert.deepEqual(toggleChoiceSelection([], extras, 31), [31])
  assert.deepEqual(toggleChoiceSelection([31], extras, 32), [31, 32])
  assert.deepEqual(toggleChoiceSelection([31, 32], extras, 33), [31, 32])
  assert.deepEqual(toggleChoiceSelection([31, 32], extras, 31), [32])
  assert.deepEqual(toggleChoiceSelection([11, 31], extras, 32), [11, 31, 32])
})

test('required options block saving until the group is satisfied', () => {
  let draft = []
  assert.match(validateSelection(products.aubergine, draft), /Choose at least 1 from Size/)

  draft = toggleChoiceSelection(draft, size, 12)
  assert.equal(validateSelection(products.aubergine, draft), null)

  const overLimit = toggleChoiceSelection([11, 12], extras, 31)
  assert.deepEqual(overLimit, [11, 12, 31])
  assert.match(validateSelection(products.aubergine, [11, 12, 31]), /Choose no more than 1 from Size/)
})

test('selected option deltas drive the dialog total and the cart snapshot', () => {
  const selected = [12, 21, 31, 32]
  assert.equal(selectionExtrasCents(products.aubergine, selected), 475)
  assert.equal(unitCents(products.aubergine, selected), 1475)
  assert.equal(selectionExtrasCents(products.aubergine, []), 0)
  assert.throws(() => unitCents(products.aubergine, []), /Choose at least 1 from Size/)

  const branch = { id: 4, name: 'Qendër', restaurantName: 'Demo Bistro' }
  const first = makeLine(branch.id, products.aubergine, selected, 2, '  No onions  ', 'line-a')
  assert.deepEqual(first.choiceIds, [12, 21, 31, 32])
  assert.deepEqual(first.snapshot.choiceNames, ['Large', 'Tahini', 'Cheese', 'Olives'])
  assert.equal(first.snapshot.unitCents, 1475)
  assert.equal(first.note, 'No onions')

  const cart = addLine(emptyCart(), branch, first)
  assert.equal(itemCount(cart), 2)
  assert.equal(estimatedSubtotal(cart), 2950)
  assert.equal(validateSelection(products.aubergine, cart.lines[0].choiceIds), null)
})

test('each choice group says once whether it is required and how many are picked', () => {
  assert.equal(groupStatus({ min_selections: 1, max_selections: 1 }, 0), 'Required · 0/1')
  assert.equal(groupStatus({ min_selections: 1, max_selections: 1 }, 1), 'Required · 1/1')
  assert.equal(groupStatus({ min_selections: 0, max_selections: 3 }, 2), 'Optional · 2/3')
})
