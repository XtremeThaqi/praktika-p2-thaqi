import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

// Without a reset, a client-side navigation keeps the old scroll offset, so
// Sign in, Join or a menu opened at the bottom of the new page.
test('one ScrollRestoration wraps every route', () => {
  const app = source('App.tsx')
  assert.equal(app.match(/<ScrollRestoration \/>/g)?.length, 1)
  assert.match(app, /function Root\(\) \{\s*return <><ScrollRestoration \/><Outlet \/><\/>/)
  assert.match(app, /createRoutesFromElements\(\s*<Route element=\{<Root \/>\}/)
})

// A CSS smooth scroll-behavior would animate that reset from the old offset up to the top.
test('the page does not smooth-scroll by default', () => {
  assert.doesNotMatch(source('index.css'), /scroll-behavior:\s*smooth/)
})

// The home page shows one skeleton per restaurant it asks for, so the list
// doesn't grow when the cards arrive and push "How it works" out of view.
test('the home page reserves a skeleton for every restaurant it requests', () => {
  const home = source('pages/HomePage.tsx')
  assert.match(home, /per_page: String\(PAGE_SIZE\)/)
  assert.match(home, /Array\.from\(\{ length: PAGE_SIZE \}, \(_, index\) => <li key=\{index\}><RestaurantCardSkeleton \/><\/li>\)/)
  // ScrollRestoration follows the #hash on every click, also a repeated one; the page doesn't need its own.
  assert.doesNotMatch(home, /useLocation/)
})

// /account#orders and /account#branches reach a lazily loaded page whose orders
// load afterwards, so the page follows the hash itself once they are in place.
test('the account page scrolls to its #hash after the orders load', () => {
  const account = source('pages/AccountPage.tsx')
  assert.match(account, /if \(ordersStatus === 'loading' \|\| !hash\) return\s+document\.getElementById\(hash\.slice\(1\)\)\?\.scrollIntoView\(\{ block: 'start' \}\)\s+\}, \[ordersStatus, hash\]\)/)
  assert.match(account, /<div id="orders"/)
  assert.match(account, /<section id="branches"/)
})
