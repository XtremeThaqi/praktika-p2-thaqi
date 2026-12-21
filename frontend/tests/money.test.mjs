import assert from 'node:assert/strict'
import test from 'node:test'
import { cents, euro, signedEuro } from '../src/lib/money.ts'

test('parses exact positive and signed euro cents after trimming', () => {
  assert.equal(cents(' 8.00 '), 800)
  assert.equal(cents('0.99'), 99)
  assert.equal(cents(' -0.50 ', true), -50)
  assert.equal(cents(' -0.00 ', true), 0)
  assert.equal(cents('10000.00'), 1_000_000)
  assert.equal(cents('-10000.00', true), -1_000_000)
})

test('rejects malformed, excessive and unauthorized negative amounts', () => {
  for (const amount of ['1.234', '10000.01', '1e2', 'NaN', '', '1,00', '+1', '1.']) {
    assert.throws(() => cents(amount))
  }
  assert.throws(() => cents(' -0.50 '))
  assert.throws(() => cents('-10000.01', true))
})

test('prices show a real minus sign: −€0.50, never €-0.50', () => {
  assert.equal(euro(-50), '−€0.50')
  assert.equal(euro(1250), '€12.50')
  assert.equal(signedEuro(50), '+€0.50')
  assert.equal(signedEuro(-50), '−€0.50')
  assert.equal(signedEuro(0), '€0.00')
})
