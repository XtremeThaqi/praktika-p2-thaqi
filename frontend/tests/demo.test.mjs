import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DEMO_ROLES, demoStartPath, isDemoSite } from '../src/lib/demo.ts'

const works = (role, branch_id) => ({ role, branch_id })

test('the demo sign-in is off unless the site is built with the flag', () => {
  for (const flag of [undefined, '', 'false', '1', 'TRUE', true]) assert.equal(isDemoSite(flag), false)
  assert.equal(isDemoSite('true'), true)
})

test('every role starts on the screen worth seeing', () => {
  const staff = { memberships: [works('manager', 9), works('kitchen', 12), works('manager', 4), works('pickup', 7)] }
  assert.equal(demoStartPath('customer', { memberships: [] }, '/account'), '/menu')
  assert.equal(demoStartPath('customer', { memberships: [] }, '/cart'), '/cart')
  assert.equal(demoStartPath('manager', staff, '/cart'), '/manage/branches/4/orders')
  assert.equal(demoStartPath('kitchen', staff, '/account'), '/kitchen/branches/12/orders')
  assert.equal(demoStartPath('pickup', staff, '/account'), '/pickup/branches/7')
  assert.equal(demoStartPath('admin', { memberships: [] }, '/account'), '/admin/overview')
  assert.equal(demoStartPath('manager', { memberships: [] }, '/account'), '/account')
})

test('the buttons offer exactly the roles the server accepts', () => {
  const source = readFileSync(new URL('../../backend/app/Support/DemoMode.php', import.meta.url), 'utf8')
  const accepted = [...source.matchAll(/'(\w+)' => '[\w-]+@demo\.sofra\.invalid'/g)].map((match) => match[1])
  assert.deepEqual(DEMO_ROLES.map((entry) => entry.role).sort(), accepted.sort())
})
