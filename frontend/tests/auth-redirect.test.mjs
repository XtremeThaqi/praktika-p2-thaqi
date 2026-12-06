import assert from 'node:assert/strict'
import test from 'node:test'
import { safeAfterAuthPath } from '../src/lib/auth-redirect.ts'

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
