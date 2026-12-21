import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { pickupInstructionsFor } from '../src/lib/customer-display.ts'
import { pageTitle } from '../src/lib/document-title.ts'
import { pickupCodeFromScan } from '../src/lib/pickup-code.ts'
import { cameraErrorMessage } from '../src/lib/qr-scan.ts'

const CODE = 'ABCD1234EFGH5678JKMNPQRS'
const SEEDED = 'Show your pickup code at the counter and pay when you collect.'

test('a scanned QR gives the pickup code only when it holds exactly one', () => {
  assert.equal(pickupCodeFromScan(CODE), CODE)
  assert.equal(pickupCodeFromScan(` abcd-1234 efgh 5678 jkmn pqrs\n`), CODE)
  assert.equal(pickupCodeFromScan('ABCD1234EFGH5678JKMNPQRO'), 'ABCD1234EFGH5678JKMNPQR0', 'O reads as zero, as when typed')
  assert.equal(pickupCodeFromScan(CODE.slice(0, 23)), null)
  assert.equal(pickupCodeFromScan(`${CODE}X`), null, 'longer text is not cut down to a code')
  assert.equal(pickupCodeFromScan('https://sofra.example/orders/19'), null)
  assert.equal(pickupCodeFromScan('ABCD1234EFGH5678JKMNPQRU'), null, 'U is not in the code alphabet')
  assert.equal(pickupCodeFromScan(''), null)
})

test('camera problems are explained, and typing is always offered', () => {
  assert.match(cameraErrorMessage({ name: 'NotAllowedError' }), /blocked/)
  assert.match(cameraErrorMessage({ name: 'NotFoundError' }), /No camera/)
  assert.match(cameraErrorMessage({ name: 'NotReadableError' }), /another app/)
  for (const cause of [new Error('boom'), null, 'nope', { name: 'NotAllowedError' }]) assert.match(cameraErrorMessage(cause), /type the code/i)
})

test('a paid order no longer tells the customer to pay when they collect', () => {
  assert.equal(pickupInstructionsFor(SEEDED, 'unpaid'), SEEDED)
  assert.equal(pickupInstructionsFor(SEEDED, null), SEEDED)
  assert.equal(pickupInstructionsFor(SEEDED, 'paid'), null)
  assert.equal(pickupInstructionsFor('Use the side door on Rruga B. Payment is taken at the till!', 'paid'), 'Use the side door on Rruga B.')
  assert.equal(pickupInstructionsFor('Ring the bell at the counter', 'paid'), 'Ring the bell at the counter')
  assert.equal(pickupInstructionsFor('Ask for Paysa at the counter.', 'paid'), 'Ask for Paysa at the counter.', 'only whole words about paying')
  assert.equal(pickupInstructionsFor('   ', 'unpaid'), null)
  assert.equal(pickupInstructionsFor(undefined, 'paid'), null)
})

test('tab titles name the screen, then what it is about', () => {
  assert.equal(pageTitle('Order #19'), 'Order #19 | Sofra')
  assert.equal(pageTitle('Orders', 'Qendër'), 'Orders · Qendër | Sofra')
  assert.equal(pageTitle('Orders', undefined), 'Orders | Sofra')
  assert.equal(pageTitle('Orders', '  '), 'Orders | Sofra')
  assert.equal(pageTitle(), 'Sofra')
})

test('every account, order, staff and admin screen sets its tab title', () => {
  for (const page of ['AccountPage', 'OrderTrackingPage', 'BranchManagementPage', 'BranchStaffPage', 'BranchOverviewPage', 'BranchReportsPage', 'ManagerOrdersPage', 'KitchenOrdersPage', 'PickupOrdersPage', 'MenuManagementPage', 'AdminOverviewPage', 'AdminUsersPage', 'RestaurantManagementPage', 'BusinessCategoriesPage']) {
    const source = readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), 'utf8')
    assert.match(source, /useDocumentTitle\(/, page)
  }
})

test('screens the live demo refuses to save say so and switch their controls off', () => {
  for (const page of ['BranchManagementPage', 'BranchStaffPage', 'AdminOverviewPage', 'AdminUsersPage', 'RestaurantManagementPage', 'BusinessCategoriesPage']) {
    const source = readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), 'utf8')
    assert.match(source, /\{demoSite && <DemoReadOnlyNotice>/, page)
    if (['BranchManagementPage', 'BranchStaffPage', 'RestaurantManagementPage'].includes(page)) assert.match(source, /<fieldset disabled=\{demoSite\}/, page)
  }
})

test('the read-only demo hides admin actions such as Suspend instead of showing them disabled', () => {
  for (const page of ['AdminUsersPage', 'BusinessCategoriesPage']) {
    const source = readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), 'utf8')
    assert.match(source, /readOnly=\{demoSite\}/, page)
    assert.doesNotMatch(source, /disabled=\{demoSite\}/, page)
  }
  const restaurants = readFileSync(new URL('../src/pages/RestaurantManagementPage.tsx', import.meta.url), 'utf8')
  assert.match(restaurants, /actions=\{!demoSite && <button/)
  assert.match(restaurants, /\{!demoSite && <div className="mt-4 flex flex-wrap gap-2">/)
  const branch = readFileSync(new URL('../src/pages/BranchManagementPage.tsx', import.meta.url), 'utf8')
  assert.match(branch, /is_platform_admin && !demoSite && <button/)
})
