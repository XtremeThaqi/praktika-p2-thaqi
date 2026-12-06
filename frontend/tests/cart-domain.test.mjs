import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addLine, canonicalChoices, editLine, emptyCart, estimatedSubtotal, itemCount,
  makeLine, removeLine, restoreCart, restoredImageUrl, restoreLine, unitCents, updateQuantity, validateSelection,
} from '../src/lib/cart-domain.ts'

const branch = { id: 3, name: 'Center', restaurantName: 'Demo restaurant' }
const product = {
  id: 10, name: 'Pizza', image_url: null, price_cents: 800,
  groups: [
    { id: 1, name: 'Size', min_selections: 1, max_selections: 1, choices: [{ id: 11, name: 'Regular', price_delta_cents: 0 }, { id: 12, name: 'Large', price_delta_cents: 200 }] },
    { id: 2, name: 'Extras', min_selections: 0, max_selections: 2, choices: [{ id: 21, name: 'Cheese', price_delta_cents: 150 }, { id: 22, name: 'Mushrooms', price_delta_cents: -50 }] },
  ],
}

test('validates required, optional, maximum, duplicate and unassigned choices', () => {
  assert.match(validateSelection(product, []), /Size/)
  assert.equal(validateSelection(product, [11]), null)
  assert.equal(validateSelection(product, [11, 21, 22]), null)
  assert.match(validateSelection(product, [11, 12]), /no more than 1/)
  assert.match(validateSelection(product, [11, 21, 22, 23]), /no longer available/)
  assert.match(validateSelection(product, [11, 11]), /only once/)
  assert.deepEqual(canonicalChoices([22, 11, 21]), [11, 21, 22])
  assert.equal(unitCents(product, [12, 21]), 1150)
  assert.equal(unitCents(product, [11, 22]), 750)
  assert.equal(unitCents({ ...product, groups: [] }, []), 800)
  assert.match(validateSelection({ ...product, price_cents: 0, groups: [{ ...product.groups[1], min_selections: 1 }] }, [22]), /invalid price/)
})

test('adds, merges, edits, counts, removes and clears cart lines without mixing branches', () => {
  const first = makeLine(branch.id, product, [12, 21], 2, '', 'line-1')
  let cart = addLine(emptyCart(), branch, first)
  assert.equal(itemCount(cart), 2)
  assert.equal(estimatedSubtotal(cart), 2300)
  cart = addLine(cart, branch, makeLine(branch.id, product, [21, 12], 1, '', 'line-2'))
  assert.equal(cart.lines.length, 1)
  assert.equal(cart.lines[0].quantity, 3)
  cart = addLine(cart, branch, makeLine(branch.id, product, [11], 1, '', 'line-3'))
  assert.equal(cart.lines.length, 2)
  cart = updateQuantity(cart, 'line-3', 2)
  assert.equal(itemCount(cart), 5)
  cart = editLine(cart, 'line-3', makeLine(branch.id, product, [11, 22], 2, 'No onion', 'replacement'))
  assert.equal(cart.lines[1].note, 'No onion')
  assert.throws(() => addLine(cart, { ...branch, id: 4 }, makeLine(4, product, [11], 1, '', 'line-4')), /branch_conflict/)
  const replaced = addLine(cart, { ...branch, id: 4 }, makeLine(4, product, [11], 1, '', 'line-4'), true)
  assert.equal(replaced.lines.length, 1)
  assert.equal(replaced.branch.id, 4)
  cart = removeLine(cart, 'line-1')
  assert.equal(cart.lines.length, 1)
  cart = removeLine(cart, 'line-3')
  assert.deepEqual(cart, emptyCart())
})

test('undo puts a removed line back where it was, with its quantity, options and note', () => {
  let cart = addLine(emptyCart(), branch, makeLine(branch.id, product, [11], 1, '', 'a'))
  const middle = makeLine(branch.id, product, [12, 21], 3, 'Well done', 'b')
  cart = addLine(cart, branch, middle)
  cart = addLine(cart, branch, makeLine(branch.id, product, [11, 22], 1, '', 'c'))

  const removed = removeLine(cart, 'b')
  assert.deepEqual(restoreLine(removed, branch, middle, 1), cart)

  // The last line: the cart had no branch left, and gets it back.
  const only = addLine(emptyCart(), branch, middle)
  const emptied = removeLine(only, 'b')
  assert.equal(emptied.branch, null)
  assert.deepEqual(restoreLine(emptied, branch, middle, 0), only)

  // Same dish and options added again meanwhile: quantities merge.
  const readded = addLine(removed, branch, makeLine(branch.id, product, [21, 12], 1, 'Well done', 'd'))
  const merged = restoreLine(readded, branch, middle, 1)
  assert.equal(merged.lines.length, 3)
  assert.equal(merged.lines.find((line) => line.id === 'd').quantity, 4)

  // A cart that now belongs to another branch is never mixed.
  const other = addLine(emptyCart(), { ...branch, id: 4 }, makeLine(4, product, [11], 1, '', 'e'))
  assert.throws(() => restoreLine(other, branch, middle, 0), /branch_conflict/)
})

test('rejects invalid quantity and bounded line rules', () => {
  for (const quantity of [0, -1, 1.5, NaN, 21]) assert.throws(() => makeLine(branch.id, product, [11], quantity, '', 'line-a'))
  assert.throws(() => makeLine(branch.id, product, [], 1, '', 'line-a'), /Size/)
  assert.throws(() => makeLine(branch.id, product, [11], 1, 'x'.repeat(501), 'line-a'), /500/)
  const cart = addLine(emptyCart(), branch, makeLine(branch.id, product, [11], 20, '', 'line-a'))
  assert.throws(() => addLine(cart, branch, makeLine(branch.id, product, [11], 1, '', 'line-b')), /at most 20/)
  assert.throws(() => updateQuantity(cart, 'line-a', 0), /1 to 20/)
})

test('restores bounded, normalized cart state and survives corrupted storage', () => {
  const line = makeLine(branch.id, product, [12, 21], 2, '', 'line-1')
  const raw = JSON.stringify({ version: 1, branch, lines: [line, { ...line, id: 'line-2', choiceIds: [21, 12], quantity: 1 }] })
  const restored = restoreCart(raw)
  assert.equal(restored.lines.length, 1)
  assert.equal(restored.lines[0].quantity, 3)
  assert.equal(restored.lines[0].snapshot.imageUrl, null)
  assert.deepEqual(restoreCart('{'), emptyCart())
  assert.deepEqual(restoreCart(JSON.stringify({ version: 2, branch, lines: [line] })), emptyCart())
  assert.deepEqual(restoreCart(JSON.stringify({ version: 1, branch, lines: [{ ...line, branchId: 99 }] })), emptyCart())
  assert.deepEqual(restoreCart(JSON.stringify({ version: 1, branch, lines: [{ ...line, quantity: 999 }] })), emptyCart())
})

test('a saved dish photo comes back only for that branch and dish', () => {
  const photo = 'http://127.0.0.1:8000/storage/menus/3/10/7e8ed043da866e90f09126d242966831.jpg'
  const line = makeLine(branch.id, { ...product, image_url: photo }, [11], 1, '', 'line-1')
  assert.equal(restoreCart(JSON.stringify({ version: 1, branch, lines: [line] })).lines[0].snapshot.imageUrl, photo)
  assert.equal(restoredImageUrl(photo, 3, 10), photo)
  assert.equal(restoredImageUrl('https://sofra.example/storage/menus/3/10/a1.webp', 3, 10), 'https://sofra.example/storage/menus/3/10/a1.webp')
  // Another branch or dish, another path, a query, credentials or another scheme: dropped.
  for (const value of [
    'http://127.0.0.1:8000/storage/menus/4/10/a.jpg',
    'http://127.0.0.1:8000/storage/menus/3/11/a.jpg',
    'http://127.0.0.1:8000/track.gif',
    'http://127.0.0.1:8000/storage/menus/3/10/a.jpg?u=1',
    'http://user:pw@127.0.0.1:8000/storage/menus/3/10/a.jpg',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    '/storage/menus/3/10/a.jpg',
    'http://127.0.0.1:8000/storage/menus/3/10/a.svg',
    42, null,
  ]) assert.equal(restoredImageUrl(value, 3, 10), null, String(value))
})
