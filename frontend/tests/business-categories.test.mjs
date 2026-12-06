import assert from 'node:assert/strict'
import test from 'node:test'
import { categoriesSummary, categoryDraftErrors, restaurantsLabel, slugFromName } from '../src/lib/business-categories.ts'

const category = (id, name, slug, isActive = true, count = 0) => ({ id, name, slug, description: null, is_active: isActive, restaurants_count: count })

test('a slug is made from the name, dropping marks and punctuation', () => {
  assert.equal(slugFromName('Grill house'), 'grill-house')
  assert.equal(slugFromName('  Ëmbëlsira & Kafe! '), 'embelsira-kafe')
  assert.equal(slugFromName('Byrek / Pite'), 'byrek-pite')
  assert.equal(slugFromName('!!!'), '')
  assert.ok(slugFromName('a '.repeat(100)).length <= 120)
  assert.ok(!slugFromName('a '.repeat(100)).endsWith('-'))
})

test('draft checks mirror the API rules, including duplicates', () => {
  const others = [category(1, 'Bakery', 'bakery')]
  assert.deepEqual(categoryDraftErrors({ name: 'Grill house', slug: 'grill-house', description: '' }, others), {})
  const errors = categoryDraftErrors({ name: ' bakery ', slug: 'bakery', description: '' }, others)
  assert.match(errors.name, /already has this name/)
  assert.match(errors.slug, /already uses/)
  assert.match(categoryDraftErrors({ name: 'X', slug: 'Bad Slug', description: '' }, []).name, /at least 2/)
  assert.match(categoryDraftErrors({ name: 'Grill', slug: 'Bad Slug', description: '' }, []).slug, /lowercase/)
  assert.match(categoryDraftErrors({ name: 'Grill', slug: 'grill--house', description: '' }, []).slug, /single hyphens/)
  assert.match(categoryDraftErrors({ name: 'Grill', slug: 'grill', description: 'x'.repeat(501) }, []).description, /500/)
})

test('counts read naturally', () => {
  assert.equal(restaurantsLabel(0), 'No restaurants')
  assert.equal(restaurantsLabel(1), '1 restaurant')
  assert.equal(restaurantsLabel(3), '3 restaurants')
  assert.equal(categoriesSummary([category(1, 'A', 'a'), category(2, 'B', 'b', false)]), '1 active type · 1 inactive')
  assert.equal(categoriesSummary([category(1, 'A', 'a'), category(2, 'B', 'b')]), '2 active types')
})
