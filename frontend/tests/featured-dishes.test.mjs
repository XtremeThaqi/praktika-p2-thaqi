import assert from 'node:assert/strict'
import test from 'node:test'
import { featuredDishes } from '../src/lib/featured-dishes.ts'

const product = (id, overrides = {}) => ({ id, name: `Dish ${id}`, image_url: null, is_available: true, ...overrides })
const entry = (branchId, products) => ({ branch: { id: branchId }, menu: { categories: [{ id: branchId * 10, name: 'Mains', products }] } })

test('the hero spotlight is a dish with a photo even when the first branch has none', () => {
  const picks = featuredDishes([
    entry(1, [product(1), product(2)]),
    entry(2, [product(3), product(4, { image_url: '/storage/menus/2/4/demo-fries.jpg' })]),
    entry(3, [product(5, { image_url: '/storage/menus/3/5/demo-croissant.jpg' })]),
  ])
  assert.deepEqual(picks.map((pick) => pick.product.id), [4, 5, 1])
  assert.equal(picks[0].branch.id, 2)
  assert.equal(picks[0].category.name, 'Mains')
})

test('each branch offers one available dish and sold-out dishes are never featured', () => {
  const picks = featuredDishes([
    entry(1, [product(1, { is_available: false, image_url: '/a.jpg' }), product(2)]),
    entry(2, [product(3, { is_available: false })]),
  ])
  assert.deepEqual(picks.map((pick) => pick.product.id), [2])
})

test('at most four dishes, and without any photos the order is kept', () => {
  const picks = featuredDishes([1, 2, 3, 4, 5].map((id) => entry(id, [product(id)])))
  assert.deepEqual(picks.map((pick) => pick.product.id), [1, 2, 3, 4])
})
