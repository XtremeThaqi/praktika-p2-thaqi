import assert from 'node:assert/strict'
import test from 'node:test'
import { afterSignInPath, canOpenAfterSignIn, safeAfterAuthPath } from '../src/lib/auth-redirect.ts'

test('returns to safe in-app paths after sign-in', () => {
  assert.equal(safeAfterAuthPath('/cart'), '/cart')
  assert.equal(safeAfterAuthPath('/orders/32'), '/orders/32')
  assert.equal(safeAfterAuthPath('/menu?search=pizza#top'), '/menu?search=pizza#top')
})

test('anything that could leave the site falls back to the account page', () => {
  const unsafe = [
    '//evil.com',
    '//evil.com/cart',
    '/\\evil.com',
    '/\\/evil.com',
    '\\\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    'https://evil.com',
    'http://evil.com/cart',
    'HTTPS://evil.com',
    'javascript:alert(1)',
    'JavaScript:alert(document.cookie)',
    ' javascript:alert(1)',
    'data:text/html,hi',
    'evil.com',
    'cart',
    '',
    null,
    undefined,
    42,
    { from: '/cart' },
  ]
  for (const value of unsafe) assert.equal(safeAfterAuthPath(value), '/account', `accepted ${JSON.stringify(value)}`)
})

test('does not send a customer back to the sign-in pages', () => {
  assert.equal(safeAfterAuthPath('/login'), '/account')
  assert.equal(safeAfterAuthPath('/register'), '/account')
})

const member = (branch_id, role) => ({ branch_id, branch_name: 'Qendër', restaurant_id: 1, restaurant_name: 'Demo Pizzeria Ardhi', role })
const customer = { is_platform_admin: false, memberships: [] }
const kitchen = { is_platform_admin: false, memberships: [member(1, 'kitchen')] }
const manager = { is_platform_admin: false, memberships: [member(1, 'manager')] }
const pickup = { is_platform_admin: false, memberships: [member(1, 'pickup')] }
const admin = { is_platform_admin: true, memberships: [] }

test('staff and admin screens open only for the matching role at that branch, or an admin', () => {
  for (const path of ['/menu', '/menu/3', '/cart', '/account', '/orders/32', '/']) assert.ok(canOpenAfterSignIn(path, customer), path)
  for (const path of ['/kitchen/branches/1/orders', '/manage/branches/1/orders', '/manage/branches/1', '/pickup/branches/1', '/admin/overview', '/admin', '/manage/x']) {
    assert.equal(canOpenAfterSignIn(path, customer), false, `customer may open ${path}`)
  }
  assert.ok(canOpenAfterSignIn('/kitchen/branches/1/orders', kitchen))
  assert.equal(canOpenAfterSignIn('/kitchen/branches/2/orders', kitchen), false)
  assert.equal(canOpenAfterSignIn('/manage/branches/1/orders', kitchen), false)
  assert.equal(canOpenAfterSignIn('/kitchen/branches/1/orders', manager), false)
  assert.ok(canOpenAfterSignIn('/manage/branches/1/menu', manager))
  assert.ok(canOpenAfterSignIn('/manage/branches/1?tab=hours', manager))
  assert.equal(canOpenAfterSignIn('/manage/branches/12/orders', manager), false)
  assert.equal(canOpenAfterSignIn('/admin/users', manager), false)
  assert.ok(canOpenAfterSignIn('/pickup/branches/1', pickup))
  for (const path of ['/admin/users', '/manage/branches/9/staff', '/kitchen/branches/4/orders', '/pickup/branches/7']) assert.ok(canOpenAfterSignIn(path, admin), path)
})

test('a customer is never sent back to a staff or admin screen', () => {
  for (const from of ['/kitchen/branches/1/orders', '/manage/branches/1/orders', '/pickup/branches/1', '/admin/overview']) {
    assert.equal(afterSignInPath(customer, from, 'customer'), '/menu', `demo customer from ${from}`)
    assert.equal(afterSignInPath(customer, from), '/account', `customer from ${from}`)
  }
})

test('a customer still goes back to the cart, an order or a menu after sign-in', () => {
  assert.equal(afterSignInPath(customer, '/cart'), '/cart')
  assert.equal(afterSignInPath(customer, '/cart', 'customer'), '/cart')
  assert.equal(afterSignInPath(customer, '/orders/32', 'customer'), '/orders/32')
  assert.equal(afterSignInPath(customer, '/menu/3'), '/menu/3')
  assert.equal(afterSignInPath(customer, undefined), '/account')
  assert.equal(afterSignInPath(customer, undefined, 'customer'), '/menu')
  assert.equal(afterSignInPath(customer, '//evil.com', 'customer'), '/menu')
})

test('staff go back to a screen their role may open, otherwise to their own start screen', () => {
  assert.equal(afterSignInPath(manager, '/kitchen/branches/1/orders', 'manager'), '/manage/branches/1/orders')
  assert.equal(afterSignInPath(manager, '/manage/branches/1/menu', 'manager'), '/manage/branches/1/menu')
  assert.equal(afterSignInPath(kitchen, '/manage/branches/1/orders', 'kitchen'), '/kitchen/branches/1/orders')
  assert.equal(afterSignInPath(pickup, '/kitchen/branches/1/orders', 'pickup'), '/pickup/branches/1')
  // The demo admin always lands on the admin overview.
  for (const from of ['/kitchen/branches/1/orders', '/manage/branches/1/orders', '/admin/users', '/cart', '/account', undefined]) {
    assert.equal(afterSignInPath(admin, from, 'admin'), '/admin/overview', String(from))
  }
  // The demo staff roles start on their own screen rather than on the cart or a menu.
  assert.equal(afterSignInPath(manager, '/cart', 'manager'), '/manage/branches/1/orders')
  assert.equal(afterSignInPath(admin, '/menu', 'admin'), '/admin/overview')
  // A real (non-demo) staff account signing in from a page it may not open lands on its account page.
  assert.equal(afterSignInPath(manager, '/kitchen/branches/1/orders'), '/account')
  assert.equal(afterSignInPath(manager, '/manage/branches/1/orders'), '/manage/branches/1/orders')
  assert.equal(afterSignInPath(manager, '/cart'), '/cart')
})

test('Kitchen, then Customer, then Manager, then Customer: each lands on a page it may open', () => {
  let page = afterSignInPath(kitchen, undefined, 'kitchen')
  assert.equal(page, '/kitchen/branches/1/orders')
  page = afterSignInPath(customer, page, 'customer')
  assert.equal(page, '/menu')
  page = afterSignInPath(manager, page, 'manager')
  assert.equal(page, '/manage/branches/1/orders')
  page = afterSignInPath(customer, page, 'customer')
  assert.equal(page, '/menu')
})
