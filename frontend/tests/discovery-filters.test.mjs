import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyFilters,
  filtersToApiParams,
  filtersToParams,
  hasNarrowingFilters,
  noResultsMessage,
  readFilters,
  resultsLabel,
  showCityFilter,
  withFilter,
} from '../src/lib/discovery-filters.ts'

const options = {
  categories: [{ slug: 'bakery', name: 'Bakery', count: 1 }, { slug: 'pizzeria', name: 'Pizzeria', count: 2 }],
  cities: [{ name: 'Ferizaj', count: 2 }, { name: 'Lipjan', count: 4 }],
}

test('filters are read from the URL and anything the API would refuse is dropped', () => {
  assert.deepEqual(readFilters(new URLSearchParams('')), emptyFilters)
  assert.deepEqual(
    readFilters(new URLSearchParams('search=%20garlic%20&category=pizzeria&city=Ferizaj&sort=dishes&page=3')),
    { search: 'garlic', category: 'pizzeria', city: 'Ferizaj', openNow: false, sort: 'dishes', page: 3 },
  )
  const bad = readFilters(new URLSearchParams(`category=Pizza%20place&sort=price&page=-2&search=${'a'.repeat(140)}&city=${'b'.repeat(140)}`))
  assert.equal(bad.category, '')
  assert.equal(bad.sort, 'name')
  assert.equal(bad.page, 1)
  assert.equal(bad.search.length, 100)
  assert.equal(bad.city.length, 120)
})

test('the URL leaves defaults out, and the API request always names the page', () => {
  assert.equal(filtersToParams(emptyFilters).toString(), '')
  const filters = { search: 'garlic', category: 'pizzeria', city: 'Ferizaj', openNow: true, sort: 'dishes', page: 2 }
  assert.equal(filtersToParams(filters).toString(), 'search=garlic&category=pizzeria&city=Ferizaj&open_now=1&sort=dishes&page=2')
  assert.equal(filtersToApiParams(emptyFilters, 12).toString(), 'page=1&per_page=12')
  // A round trip through the URL gives back the same filters.
  assert.deepEqual(readFilters(filtersToParams(filters)), filters)
})

test('changing a filter goes back to page 1; only sort leaves the list unnarrowed', () => {
  const onPage3 = { ...emptyFilters, page: 3 }
  assert.equal(withFilter(onPage3, { category: 'bakery' }).page, 1)
  assert.equal(withFilter(onPage3, { page: 4 }).page, 4)
  assert.equal(hasNarrowingFilters({ ...emptyFilters, sort: 'dishes' }), false)
  assert.equal(hasNarrowingFilters({ ...emptyFilters, city: 'Lipjan' }), true)
})

test('the results line names the count and what is filtering it', () => {
  assert.equal(resultsLabel(4, emptyFilters, options), '4 restaurants')
  assert.equal(resultsLabel(1, { ...emptyFilters, category: 'pizzeria' }, options), '1 restaurant · Pizzeria')
  assert.equal(resultsLabel(2, { ...emptyFilters, category: 'pizzeria', city: 'Ferizaj' }, options), '2 restaurants · Pizzeria in Ferizaj')
  assert.equal(resultsLabel(0, { ...emptyFilters, search: 'soup', city: 'Lipjan' }, options), '0 restaurants · in Lipjan for “soup”')
  // A category that is no longer offered is not named.
  assert.equal(resultsLabel(0, { ...emptyFilters, category: 'gone' }, options), '0 restaurants')
})

test('the empty state says exactly what is filtering the list', () => {
  assert.equal(noResultsMessage(emptyFilters, options), 'Restaurants appear here once they have dishes available to order.')
  assert.equal(noResultsMessage({ ...emptyFilters, category: 'bakery', city: 'Ferizaj' }, options), 'No bakery in Ferizaj is taking orders right now.')
  assert.equal(noResultsMessage({ ...emptyFilters, search: 'soup' }, options), 'No restaurant matching “soup” is taking orders right now.')
  assert.equal(noResultsMessage({ ...emptyFilters, sort: 'dishes' }, options), 'Restaurants appear here once they have dishes available to order.')
})

test('the city choice appears only when there is a choice, or one is applied', () => {
  assert.equal(showCityFilter(emptyFilters, options), true)
  const oneCity = { ...options, cities: [{ name: 'Lipjan', count: 6 }] }
  assert.equal(showCityFilter(emptyFilters, oneCity), false)
  assert.equal(showCityFilter({ ...emptyFilters, city: 'Lipjan' }, oneCity), true)
})

test('open now is read only from open_now=1, narrows the list and is named in the labels', () => {
  assert.equal(readFilters(new URLSearchParams('open_now=1')).openNow, true)
  assert.equal(readFilters(new URLSearchParams('open_now=yes')).openNow, false)
  const openNow = { ...emptyFilters, openNow: true }
  assert.equal(hasNarrowingFilters(openNow), true)
  assert.equal(withFilter({ ...emptyFilters, page: 3 }, { openNow: true }).page, 1)
  assert.equal(resultsLabel(3, openNow, options), '3 restaurants · open now')
  assert.equal(resultsLabel(2, { ...openNow, category: 'pizzeria', city: 'Lipjan' }, options), '2 restaurants · Pizzeria in Lipjan · open now')
  assert.equal(noResultsMessage({ ...openNow, category: 'bakery' }, options), 'No bakery is open right now.')
})
