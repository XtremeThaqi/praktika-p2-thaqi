import test from 'node:test'
import assert from 'node:assert/strict'
import { statusLabel } from '../src/lib/status-tone.ts'

test('stored statuses read as sentence case', () => {
  assert.equal(statusLabel('approved'), 'Approved')
  assert.equal(statusLabel('active'), 'Active')
  assert.equal(statusLabel('in_progress'), 'In progress')
  assert.equal(statusLabel(''), '')
})
