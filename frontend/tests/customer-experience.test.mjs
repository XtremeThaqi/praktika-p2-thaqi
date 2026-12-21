import assert from 'node:assert/strict'
import test from 'node:test'
import { groupOpeningHours, hasUnlistedWeekday, hourRangeLabel, needsTimeZoneNote, openingState } from '../src/lib/restaurant-hours.ts'
import {
  accountSummary,
  customerStatusLabel,
  formatAddress,
  formatCustomerDateTime,
  formatCustomerTimeOrDate,
  formatNotificationTime,
  groupCustomerOrders,
  itemsSummary,
  notificationHref,
  ORDER_STEPS,
  orderCardTitle,
  orderStepIndex,
  paymentPresentation,
  pickupChoiceLabel,
  staffRoleLabel,
} from '../src/lib/customer-display.ts'
import { orderProgress, stageStateLabel } from '../src/lib/order-progress.ts'
import { customerNavActions, showCustomerFooter } from '../src/lib/customer-navigation.ts'
import { productIdFromHash } from '../src/lib/menu-navigation.ts'
import { euro } from '../src/lib/money.ts'

const hours = (weekday, opens, closes, nextDay = false) => ({
  weekday, opens_at: opens, closes_at: closes, closes_next_day: nextDay,
})

test('opening hours consolidate only identical adjacent days', () => {
  const weekdays = [1, 2, 3, 4, 5].map((day) => hours(day, '09:00', '18:00'))
  const weekend = [6, 7].map((day) => hours(day, '10:00', '16:00'))
  const grouped = groupOpeningHours([...weekdays, ...weekend])

  assert.deepEqual(grouped.map((group) => group.label), ['Monday–Friday', 'Saturday and Sunday'])
  assert.deepEqual(grouped.map((group) => group.shortLabel), ['Mon–Fri', 'Sat–Sun'])
  assert.equal(grouped[0].ranges, '09:00–18:00')
  assert.equal(grouped[1].ranges, '10:00–16:00')

  const everyDay = groupOpeningHours([1, 2, 3, 4, 5, 6, 7].map((day) => hours(day, '09:00', '23:00')))
  assert.deepEqual(everyDay.map((group) => group.label), ['Every day'])
  assert.deepEqual(everyDay.map((group) => group.shortLabel), ['Every day'])

  // Different shifts are never merged into one label.
  const mixed = groupOpeningHours([
    hours(1, '09:00', '18:00'),
    hours(2, '09:00', '18:00'),
    hours(3, '10:00', '16:00'),
    hours(1, '19:00', '23:00'),
  ])
  assert.deepEqual(mixed.map((group) => group.label), ['Monday', 'Tuesday', 'Wednesday'])
  assert.deepEqual(mixed.map((group) => group.shortLabel), ['Mon', 'Tue', 'Wed'])
  assert.equal(mixed[0].ranges, '09:00–18:00, 19:00–23:00')
})

test('the closed-days and timezone notes appear only when they apply', () => {
  assert.equal(hasUnlistedWeekday([1, 2, 3, 4, 5, 6, 7].map((day) => hours(day, '09:00', '18:00'))), false)
  assert.equal(hasUnlistedWeekday([1, 2, 3, 4, 5, 6].map((day) => hours(day, '09:00', '18:00'))), true)
  assert.equal(hasUnlistedWeekday([]), true)
  assert.equal(needsTimeZoneNote('Europe/Belgrade', 'Europe/Belgrade'), false)
  assert.equal(needsTimeZoneNote('Europe/Belgrade', 'America/New_York'), true)
  assert.equal(needsTimeZoneNote('Europe/Belgrade', null), true)
})

test('overnight ranges are labelled and grouped', () => {
  assert.equal(hourRangeLabel(hours(5, '22:00', '02:00', true)), '22:00–02:00 next day')
  const grouped = groupOpeningHours([hours(5, '22:00', '02:00', true), hours(6, '22:00', '02:00', true)])
  assert.equal(grouped[0].label, 'Friday and Saturday')
  assert.equal(grouped[0].ranges, '22:00–02:00 next day')
})

test('openingState uses the branch timezone and handles overnight hours', () => {
  const weekdayHours = [1, 2, 3, 4, 5].map((day) => hours(day, '09:00', '18:00'))

  const lateMorningUtc = new Date('2026-12-03T10:30:00Z') // 11:30 in Belgrade
  const open = openingState(weekdayHours, 'Europe/Belgrade', lateMorningUtc)
  assert.equal(open.state, 'open')
  assert.equal(open.closesAt, '18:00')

  const eveningUtc = new Date('2026-12-03T20:00:00Z') // 21:00
  assert.equal(openingState(weekdayHours, 'Europe/Belgrade', eveningUtc).state, 'closed')

  const saturdayUtc = new Date('2026-12-05T10:30:00Z')
  assert.equal(openingState(weekdayHours, 'Europe/Belgrade', saturdayUtc).state, 'closed')

  const overnight = [hours(5, '22:00', '02:00', true)]
  const afterMidnight = new Date('2026-12-05T00:30:00Z') // Saturday 01:30 in Belgrade
  assert.equal(openingState(overnight, 'Europe/Belgrade', afterMidnight).state, 'open')
  assert.equal(openingState(overnight, 'Europe/Belgrade', new Date('2026-12-06T00:30:00Z')).state, 'closed')

  assert.equal(openingState([], 'Europe/Belgrade', lateMorningUtc).state, 'unknown')
  assert.equal(openingState(weekdayHours, 'Not/AZone', lateMorningUtc).state, 'unknown')

  // Malformed records do not prove the branch is closed.
  assert.equal(openingState([hours(1, 'not-a-time', '18:00')], 'Europe/Belgrade', lateMorningUtc).state, 'unknown')
  assert.equal(openingState([hours(9, '09:00', '18:00')], 'Europe/Belgrade', lateMorningUtc).state, 'unknown')
  const mixedValidAndMalformed = [hours(4, '09:00', '18:00'), hours(4, 'bad', '18:00')]
  assert.equal(openingState(mixedValidAndMalformed, 'Europe/Belgrade', lateMorningUtc).state, 'open')
})

test('whole-day hours read as open 24 hours without changing the open state', () => {
  const allDay = [1, 2, 3, 4, 5, 6, 7].map((day) => hours(day, '00:00', '23:59'))
  const now = new Date('2026-12-03T10:30:00Z')
  const state = openingState(allDay, 'Europe/Belgrade', now)
  assert.equal(state.state, 'open')
  assert.equal(state.label, 'Open 24 hours')
  assert.equal(state.closesAt, '23:59')
  assert.equal(openingState([hours(4, '00:00', '00:00', true)], 'Europe/Belgrade', now).label, 'Open 24 hours')

  assert.equal(hourRangeLabel(hours(1, '00:00', '23:59')), '24 hours')
  assert.deepEqual(groupOpeningHours(allDay).map((group) => [group.label, group.ranges]), [['Every day', '24 hours']])

  // An ordinary shift keeps its closing time.
  assert.equal(openingState([hours(4, '09:00', '18:00')], 'Europe/Belgrade', now).label, 'Open now · until 18:00')
  assert.equal(hourRangeLabel(hours(1, '00:00', '18:00')), '00:00–18:00')
})

test('pickup choices distinguish ASAP from scheduled and avoid missing-data labels', () => {
  assert.equal(pickupChoiceLabel('asap', null), 'As soon as possible')
  assert.equal(pickupChoiceLabel('scheduled', null), 'Scheduled pickup')
  const scheduled = pickupChoiceLabel('scheduled', '2026-12-05T18:15:00Z', 'Europe/Belgrade')
  assert.match(scheduled, /^Scheduled for /)
  assert.match(scheduled, /Dec|12/)
  assert.equal(formatAddress(['Rruga Demo 1', null, '', 'Lipjan']), 'Rruga Demo 1, Lipjan')
})

test('payment presentation never contradicts the order status', () => {
  assert.equal(paymentPresentation('rejected', 'unpaid'), 'No payment was collected.')
  assert.equal(paymentPresentation('cancelled', 'unpaid'), 'No payment was collected.')
  assert.equal(paymentPresentation('cancelled', 'paid'), 'Paid before it was cancelled. Contact the restaurant about a refund.')
  assert.equal(paymentPresentation('rejected', 'paid'), 'Paid before it was rejected. Contact the restaurant about a refund.')
  assert.equal(paymentPresentation('pending', 'unpaid'), 'Not paid. Pay at the counter.')
  assert.equal(paymentPresentation('accepted', 'unpaid'), 'Not paid. Pay at the counter.')
  assert.equal(paymentPresentation('preparing', 'unpaid'), 'Not paid. Pay at the counter.')
  assert.equal(paymentPresentation('ready', 'unpaid'), 'Not paid. Pay at the counter.')
  assert.equal(paymentPresentation('ready', 'paid'), 'Paid.')
  assert.equal(paymentPresentation('completed', 'paid'), 'Paid.')
  assert.equal(paymentPresentation('pending', null), 'Not paid. Pay at the counter.')
  assert.equal(paymentPresentation('rejected', null), 'No payment was collected.')
})

test('order progress maps real statuses to customer stages', () => {
  const history = [
    { to_status: 'pending', changed_at_utc: '2026-12-01T10:00:00Z' },
    { to_status: 'accepted', changed_at_utc: '2026-12-01T10:02:00Z' },
    { to_status: 'preparing', changed_at_utc: '2026-12-01T10:05:00Z' },
    { to_status: 'ready', changed_at_utc: '2026-12-01T10:18:00Z' },
    { to_status: 'completed', changed_at_utc: '2026-12-01T10:30:00Z' },
  ]

  const pending = orderProgress('pending', history.slice(0, 1))
  assert.equal(pending.stages[0].state, 'current')
  assert.equal(pending.stages[1].state, 'upcoming')
  assert.equal(pending.currentKey, 'placed')

  const preparing = orderProgress('preparing', history.slice(0, 3))
  assert.deepEqual(preparing.stages.map((stage) => stage.state), ['complete', 'complete', 'current', 'upcoming', 'upcoming'])
  assert.equal(preparing.stages[2].changedAt, '2026-12-01T10:05:00Z')

  const ready = orderProgress('ready', history.slice(0, 4))
  assert.equal(ready.currentKey, 'ready')
  assert.equal(ready.stages[4].state, 'upcoming')

  const completed = orderProgress('completed', history)
  assert.equal(completed.currentKey, 'collected')
  assert.ok(completed.stages.every((stage) => stage.state === 'complete'))

  assert.equal(stageStateLabel('complete'), 'Done')
  assert.equal(stageStateLabel('current'), 'Current step')
  assert.equal(stageStateLabel('upcoming'), 'Upcoming')

  const cancelled = orderProgress('cancelled', history.slice(0, 2))
  assert.equal(cancelled.terminal, 'cancelled')
  assert.deepEqual(cancelled.stages.map((stage) => stage.state), ['complete', 'complete', 'upcoming', 'upcoming', 'upcoming'])
})

test('customer-facing status labels and item summaries are readable', () => {
  assert.equal(customerStatusLabel('pending'), 'Placed')
  assert.equal(customerStatusLabel('completed'), 'Collected')
  assert.equal(customerStatusLabel('preparing'), 'Preparing')
  assert.equal(customerStatusLabel('ready'), 'Ready')
  assert.equal(itemsSummary([]), null)
  assert.equal(itemsSummary([{ quantity: 2, product_name_snapshot: 'Margherita' }]), '2× Margherita')
  assert.equal(itemsSummary([
    { quantity: 2, product_name_snapshot: 'Margherita' },
    { quantity: 1, product_name_snapshot: 'Fries' },
    { quantity: 1, product_name_snapshot: 'Lemonade' },
  ]), '2× Margherita, 1× Fries + 1 more')
})

test('notifications route to orders and show short timestamps', () => {
  assert.equal(notificationHref({ tracking_path: '/orders/12', order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: '/orders/12?tab=status#top', order_id: 12 }), '/orders/12?tab=status#top')
  assert.equal(notificationHref({ tracking_path: null, order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: 'https://elsewhere.invalid', order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: null, order_id: null }), '/account')
  assert.equal(notificationHref({ tracking_path: '//elsewhere.invalid', order_id: null }), '/account')

  // Strict same-origin validation: no external redirects via browser quirks.
  assert.equal(notificationHref({ tracking_path: '/\\evil.example', order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: '\\evil.example', order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: '/orders\\12', order_id: null }), '/account')
  assert.equal(notificationHref({ tracking_path: '/orders/12\u0000', order_id: null }), '/account')
  assert.equal(notificationHref({ tracking_path: '/orders/12\n', order_id: null }), '/account')
  assert.equal(notificationHref({ tracking_path: '/orders/12\u007F', order_id: null }), '/account')
  assert.equal(notificationHref({ tracking_path: '', order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: '   ', order_id: null }), '/account')
  assert.equal(notificationHref({ tracking_path: 'orders/12', order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: undefined, order_id: 12 }), '/orders/12')
  assert.equal(notificationHref({ tracking_path: '/orders/12', order_id: null }, 'https://sofra.test'), '/orders/12')

  const text = formatNotificationTime('2026-12-03T14:05:33Z', new Date('2026-12-03T15:00:00Z'))
  assert.ok(text.length > 0)
  assert.doesNotMatch(text, /:\d{2}:\d{2}/)
  assert.equal(formatNotificationTime('not-a-date'), 'Recently')
})

test('customer navigation exposes only values the header renders', () => {
  const guest = customerNavActions({ signedIn: false, isStaff: false, itemCount: 0 })
  assert.deepEqual(guest, { signedIn: false, showStaffBranches: false, showCartCount: false, showHowItWorks: true, showCustomerLinks: true, afterSignIn: null })

  const customer = customerNavActions({ signedIn: true, isStaff: false, itemCount: 3 })
  assert.deepEqual(customer, { signedIn: true, showStaffBranches: false, showCartCount: true, showHowItWorks: false, showCustomerLinks: true, afterSignIn: null })

  const staff = customerNavActions({ signedIn: true, isStaff: true, itemCount: 0 })
  assert.deepEqual(staff, { signedIn: true, showStaffBranches: true, showCartCount: false, showHowItWorks: false, showCustomerLinks: true, afterSignIn: null })

  // A guest with a cart goes back to it after signing in or joining.
  assert.equal(customerNavActions({ signedIn: false, isStaff: false, itemCount: 2 }).afterSignIn, '/cart')
})

test('staff workspaces get a header without cart, menus, orders or notifications', () => {
  for (const pathname of ['/kitchen/branches/1/orders', '/pickup/branches/1', '/manage/branches/1/orders', '/manage/branches/1/overview', '/admin/users']) {
    const nav = customerNavActions({ signedIn: true, isStaff: true, itemCount: 2, pathname })
    assert.equal(nav.showCustomerLinks, false, pathname)
    assert.equal(nav.showCartCount, false, pathname)
    assert.equal(nav.showStaffBranches, true, pathname)
  }
  for (const pathname of ['/', '/menu', '/menu/1', '/cart', '/account', '/orders/4', '/kitchenware']) {
    assert.equal(customerNavActions({ signedIn: true, isStaff: true, itemCount: 2, pathname }).showCustomerLinks, true, pathname)
  }
})

test('cart amounts stay exact in the customer summary', () => {
  assert.equal(euro(0), '€0.00')
  assert.equal(euro(2650), '€26.50')
  assert.equal(euro(123456), '€1,234.56')
})

test('order history groups active and previous orders newest first', () => {
  const order = (id, status, createdAt) => ({ id, status, created_at: createdAt })
  const groups = groupCustomerOrders([
    order(1, 'completed', '2026-11-01T10:00:00Z'),
    order(2, 'preparing', '2026-12-03T10:00:00Z'),
    order(3, 'cancelled', '2026-11-20T10:00:00Z'),
    order(4, 'pending', '2026-12-02T10:00:00Z'),
  ])

  assert.deepEqual(groups.map((group) => group.key), ['active', 'previous'])
  assert.deepEqual(groups[0].orders.map((entry) => entry.id), [2, 4])
  assert.deepEqual(groups[1].orders.map((entry) => entry.id), [3, 1])
  assert.deepEqual(groupCustomerOrders([]), [])
})

test('account orders map to the four customer steps and a summary line', () => {
  assert.deepEqual([...ORDER_STEPS], ['Placed', 'Accepted', 'Preparing', 'Ready'])
  assert.deepEqual(['pending', 'accepted', 'preparing', 'ready', 'completed', 'cancelled', 'rejected', 'odd'].map(orderStepIndex), [0, 1, 2, 3, -1, -1, -1, -1])

  const o = (status) => ({ status })
  assert.equal(accountSummary([o('ready'), o('pending')]), 'Your order is ready for pickup.')
  assert.equal(accountSummary([o('ready'), o('ready')]), '2 orders are ready for pickup.')
  assert.equal(accountSummary([o('preparing'), o('completed')]), 'You have one order in progress.')
  assert.equal(accountSummary([o('pending'), o('accepted')]), 'You have 2 orders in progress.')
  assert.equal(accountSummary([o('completed'), o('cancelled')]), 'Nothing in progress right now.')
  assert.equal(accountSummary([]), 'Your orders will appear here.')
})

test('ready times drop the date when they fall on the same day in the branch timezone', () => {
  const now = new Date('2026-12-05T20:00:00Z')
  assert.equal(formatCustomerTimeOrDate('2026-12-05T21:30:00Z', 'Europe/Belgrade', now), '22:30')
  // 23:30 UTC is already the next day in Belgrade.
  assert.equal(formatCustomerTimeOrDate('2026-12-05T23:30:00Z', 'Europe/Belgrade', now), 'Tomorrow 00:30')
  assert.equal(formatCustomerTimeOrDate(null), null)
  assert.equal(formatCustomerTimeOrDate('nope'), null)
})

test('order cards lead with the restaurant only when the API sends it', () => {
  const branch = { id: 1, name: 'Qendër', city: 'Lipjan', timezone: 'Europe/Belgrade', pickup_instructions: null }
  assert.deepEqual(orderCardTitle({ id: 32, restaurant: { id: 1, name: 'Furra e Çarshisë' }, branch }), { title: 'Furra e Çarshisë', place: 'Qendër, Lipjan · Order #32' })
  assert.deepEqual(orderCardTitle({ id: 32, restaurant: null, branch }), { title: 'Order #32', place: 'Qendër, Lipjan' })
  assert.deepEqual(orderCardTitle({ id: 32, branch }), { title: 'Order #32', place: 'Qendër, Lipjan' })
  assert.deepEqual(orderCardTitle({ id: 32, restaurant: { id: 1, name: '  ' }, branch: null }), { title: 'Order #32', place: '' })
  assert.deepEqual(orderCardTitle({ id: 7, restaurant: { id: 1, name: 'Lisi' }, branch: null }), { title: 'Lisi', place: 'Order #7' })
})

test('product deep links resolve only real product anchors', () => {
  assert.equal(productIdFromHash('#menu-product-42'), 42)
  assert.equal(productIdFromHash('#menu-category-42'), null)
  assert.equal(productIdFromHash('#menu-product-0'), null)
  assert.equal(productIdFromHash('#menu-product-abc'), null)
  assert.equal(productIdFromHash(''), null)
})

test('missing timestamps stay empty instead of rendering a fake time', () => {
  assert.equal(formatCustomerDateTime(null), null)
  assert.equal(formatCustomerDateTime(undefined), null)
  assert.equal(formatCustomerDateTime('not-a-date'), null)
  assert.ok(formatCustomerDateTime('2026-12-05T18:15:00Z', 'Europe/Belgrade'))
})

test('staff roles read as capitalized names', () => {
  assert.equal(staffRoleLabel('manager'), 'Manager')
  assert.equal(staffRoleLabel('kitchen'), 'Kitchen')
  assert.equal(staffRoleLabel('pickup'), 'Pickup')
  assert.equal(staffRoleLabel('auditor'), 'Auditor')
})

test('the footer keeps the browse note and cart link for visitors and customers only', () => {
  assert.equal(showCustomerFooter({ isStaff: false }), true)
  assert.equal(showCustomerFooter({ isStaff: true }), false)
})
