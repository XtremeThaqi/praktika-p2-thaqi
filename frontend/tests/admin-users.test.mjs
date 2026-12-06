import assert from 'node:assert/strict'
import test from 'node:test'
import { accountKind, membershipLabels, resultsLabel, suspendBlockedReason, userQuery } from '../src/lib/admin-users.ts'
import { authFailureCopy } from '../src/lib/auth-form.ts'

const account = (overrides = {}) => ({
  id: 5, name: 'Besa', email: 'besa@example.test', is_platform_admin: false, suspended_at: null, created_at: '2026-12-01T10:00:00Z', memberships: [], ...overrides,
})

test('each account is an administrator, staff member or customer', () => {
  assert.equal(accountKind(account({ is_platform_admin: true })), 'Administrator')
  assert.equal(accountKind(account({ memberships: [{ branch_id: 1, branch_name: 'Qendër', restaurant_name: 'Demo Pizzeria', role: 'kitchen' }] })), 'Staff')
  assert.equal(accountKind(account()), 'Customer')
})

test('branch roles read as role, branch and restaurant', () => {
  assert.deepEqual(membershipLabels(account({ memberships: [
    { branch_id: 1, branch_name: 'Qendër', restaurant_name: 'Demo Pizzeria', role: 'manager' },
    { branch_id: 2, branch_name: null, restaurant_name: null, role: 'pickup' },
  ] })), ['Manager · Qendër (Demo Pizzeria)', 'Pickup counter · Branch 2'])
})

test('the screen never offers to suspend yourself or an administrator', () => {
  assert.equal(suspendBlockedReason(account({ id: 9 }), 9), 'This is your account.')
  assert.equal(suspendBlockedReason(account({ is_platform_admin: true }), 9), 'Administrators cannot be suspended here.')
  assert.equal(suspendBlockedReason(account(), 9), null)
})

test('the list query leaves out empty filters and the first page', () => {
  assert.equal(userQuery({ search: '  ', status: '', type: '', page: 1 }), '')
  assert.equal(userQuery({ search: ' besa ', status: 'suspended', type: 'staff', page: 3 }), 'search=besa&status=suspended&type=staff&page=3')
  assert.equal(resultsLabel(1), '1 account')
  assert.equal(resultsLabel(0), '0 accounts')
})

test('a suspended account is told so at sign-in, with no field errors', () => {
  const copy = authFailureCopy('login', { status: 403, message: 'This account is suspended.', fields: {}, code: 'account_suspended' })
  assert.match(copy.message, /suspended/)
  assert.deepEqual(copy.fields, {})
  assert.match(authFailureCopy('login', { status: 401, message: 'Invalid credentials.', fields: {} }).message, /don’t match/)
})
