import assert from 'node:assert/strict'
import test from 'node:test'
import { assignableRoles, canEditMember, roleLabel, rosterSummary, sortRoster, staffEmailError } from '../src/lib/staff-roster.ts'

const member = (id, name, role, isActive = true, userId = id + 100) => ({
  id, user: { id: userId, name, email: `${name.toLowerCase()}@example.test` }, station_id: null, station: null, role, is_active: isActive,
})

test('managers assign kitchen and pickup; only administrators can assign managers', () => {
  assert.deepEqual(assignableRoles(false), ['kitchen', 'pickup'])
  assert.deepEqual(assignableRoles(true), ['kitchen', 'pickup', 'manager'])
  assert.equal(roleLabel('pickup'), 'Pickup counter')
})

test('a manager cannot edit their own access or another manager, mirroring the API', () => {
  const manager = { id: 7, isAdmin: false }
  assert.equal(canEditMember(member(1, 'Self', 'manager', true, 7), manager), false)
  assert.equal(canEditMember(member(2, 'Other', 'manager'), manager), false)
  assert.equal(canEditMember(member(3, 'Cook', 'kitchen'), manager), true)
  assert.equal(canEditMember(member(4, 'Counter', 'pickup', false), manager), true)
  assert.equal(canEditMember(member(2, 'Other', 'manager'), { id: 99, isAdmin: true }), true)
})

test('the roster lists active people first, then by role and name', () => {
  const sorted = sortRoster([
    member(1, 'Zana', 'pickup'),
    member(2, 'Arben', 'kitchen', false),
    member(3, 'besa', 'kitchen'),
    member(4, 'Agim', 'kitchen'),
    member(5, 'Drita', 'manager'),
  ])
  assert.deepEqual(sorted.map((entry) => entry.user.name), ['Drita', 'Agim', 'besa', 'Zana', 'Arben'])
})

test('the roster summary counts active and inactive people', () => {
  assert.equal(rosterSummary([member(1, 'A', 'kitchen')]), '1 active person')
  assert.equal(rosterSummary([member(1, 'A', 'kitchen'), member(2, 'B', 'pickup'), member(3, 'C', 'pickup', false)]), '2 active people · 1 inactive')
})

test('the email check catches blanks and obvious typos only', () => {
  assert.match(staffEmailError('  '), /Enter the email/)
  assert.match(staffEmailError('name@example'), /valid email/)
  assert.match(staffEmailError('two words@example.test'), /valid email/)
  assert.equal(staffEmailError(' cook@example.test '), '')
})
