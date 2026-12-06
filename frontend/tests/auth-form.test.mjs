import assert from 'node:assert/strict'
import test from 'node:test'
import { authFailureCopy, firstAuthProblem, validateAuthForm } from '../src/lib/auth-form.ts'

const values = (overrides = {}) => ({ name: 'Arbër Krasniqi', email: 'arber@example.com', password: 'a-long-password', confirmation: 'a-long-password', ...overrides })

test('valid sign-in and registration forms have no problems', () => {
  assert.deepEqual(validateAuthForm('login', values({ name: '', confirmation: '' })), {})
  assert.deepEqual(validateAuthForm('register', values()), {})
})

test('client validation explains each field in plain words', () => {
  assert.deepEqual(validateAuthForm('login', values({ email: '', password: '' })), {
    email: 'Enter your email address.',
    password: 'Enter your password.',
  })
  const errors = validateAuthForm('register', values({ name: ' A ', email: 'not-an-email', password: 'short', confirmation: 'other' }))
  assert.equal(errors.name, 'Enter your name, at least 2 characters.')
  assert.equal(errors.email, 'Enter an email address like name@example.com.')
  assert.equal(errors.password, 'Use at least 12 characters.')
  assert.equal(errors.confirmation, 'The passwords don’t match.')
  assert.equal(firstAuthProblem(errors), 'name')
  assert.equal(firstAuthProblem({ confirmation: 'x', email: 'y' }), 'email')
  assert.equal(firstAuthProblem({}), null)
})

test('wrong password, taken email and throttling get customer copy', () => {
  assert.deepEqual(authFailureCopy('login', { status: 401, message: 'Invalid credentials.', fields: {} }), {
    message: 'That email and password don’t match. Check both and try again.', fields: {}, emailTaken: false,
  })
  assert.deepEqual(authFailureCopy('register', { status: 422, message: 'The email has already been taken.', fields: { email: ['The email has already been taken.'] } }), {
    message: null, fields: { email: 'An account with this email already exists.' }, emailTaken: true,
  })
  assert.equal(authFailureCopy('login', { status: 429, message: 'Too Many Attempts.', fields: {} }).message, 'Too many attempts. Wait a minute, then try again.')
  assert.equal(authFailureCopy('login', { status: 500, message: 'Server Error', fields: {} }).message, 'Something went wrong on our side. Please try again in a moment.')
  assert.equal(authFailureCopy('login', { status: 0, message: '', fields: {} }).message, 'We couldn’t reach Sofra. Check your connection and try again.')
  assert.equal(authFailureCopy('login', { status: 419, message: 'CSRF token mismatch.', fields: {} }).message, 'Your session expired. Please try again.')
})

test('other server validation is mapped to the right field or shown as a message', () => {
  const copy = authFailureCopy('register', { status: 422, message: 'Invalid.', fields: {
    password: ['The password field confirmation does not match.'],
    name: ['The name field must be at least 2 characters.'],
  } })
  assert.deepEqual(copy.fields, { confirmation: 'The passwords don’t match.', name: 'The name field must be at least 2 characters.' })
  assert.equal(copy.message, null)
  assert.equal(authFailureCopy('register', { status: 422, message: 'x', fields: { request: ['Unexpected registration fields are not allowed.'] } }).message, 'Unexpected registration fields are not allowed.')
  assert.equal(authFailureCopy('login', { status: 403, message: 'Forbidden.', fields: {} }).message, 'Forbidden.')
})
