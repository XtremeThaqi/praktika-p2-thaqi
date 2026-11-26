import assert from 'node:assert/strict'
import test from 'node:test'
import { euro } from '../src/lib/money.ts'
import {
  dateKeyInTimeZone,
  defaultReportRange,
  formatPreparationDuration,
  isValidReportDate,
  reportMetrics,
  reportProductRows,
  reportViewState,
  shiftDateKey,
  validateReportRange,
} from '../src/lib/reports.ts'

function report(overrides = {}) {
  return {
    branch: { id: 4, name: 'Qendra', timezone: 'Europe/Belgrade' },
    range: {
      from: '2026-11-13',
      to: '2026-11-19',
      timezone: 'Europe/Belgrade',
      from_utc: '2026-11-12T23:00:00+00:00',
      to_exclusive_utc: '2026-11-19T23:00:00+00:00',
    },
    summary: {
      orders: 12,
      collected_revenue_cents: 3450,
      average_preparation_seconds: 905,
      late_ready_orders: 2,
      cancelled_orders: 1,
      rejected_orders: 3,
    },
    top_products: [
      { product_name: 'Historical soup', quantity: 8 },
      { product_name: 'Grilled plate', quantity: 5 },
      { product_name: 'Lemonade', quantity: 4 },
    ],
    ...overrides,
  }
}

test('validates real calendar date keys, including leap days and malformed input', () => {
  assert.equal(isValidReportDate('2024-02-29'), true)
  assert.equal(isValidReportDate('2026-11-19'), true)
  assert.equal(isValidReportDate('2026-02-29'), false)
  assert.equal(isValidReportDate('2026-13-01'), false)
  assert.equal(isValidReportDate('2026-11-31'), false)
  assert.equal(isValidReportDate('2026-1-01'), false)
  assert.equal(isValidReportDate('19-11-2026'), false)
  assert.equal(isValidReportDate(''), false)
})

test('rejects invalid and reversed report ranges before submission', () => {
  assert.equal(validateReportRange('2026-11-13', '2026-11-19'), null)
  assert.match(validateReportRange('2026-11-20', '2026-11-19'), /start date must be on or before/i)
  assert.match(validateReportRange('2026-02-30', '2026-03-01'), /valid start and end dates/i)
  assert.match(validateReportRange('', '2026-03-01'), /valid start and end dates/i)
})

test('defaults to the branch calendar day and the six preceding days', () => {
  assert.equal(dateKeyInTimeZone('Europe/Belgrade', Date.UTC(2026, 10, 19, 10, 0)), '2026-11-19')
  assert.deepEqual(defaultReportRange('Europe/Belgrade', Date.UTC(2026, 10, 19, 10, 0)), { from: '2026-11-13', to: '2026-11-19' })
  // 23:30 UTC is already the next calendar day in Europe/Belgrade.
  assert.deepEqual(defaultReportRange('Europe/Belgrade', Date.UTC(2026, 10, 19, 23, 30)), { from: '2026-11-14', to: '2026-11-20' })
  assert.equal(shiftDateKey('2024-03-01', -1), '2024-02-29')
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01')
})

test('formats preparation durations from the API seconds value', () => {
  assert.equal(formatPreparationDuration(null), '—')
  assert.equal(formatPreparationDuration(undefined), '—')
  assert.equal(formatPreparationDuration(45), '45 sec')
  assert.equal(formatPreparationDuration(900), '15 min')
  assert.equal(formatPreparationDuration(905), '15 min 5 sec')
  assert.equal(formatPreparationDuration(1200), '20 min')
})

test('renders the main metrics from the API summary with exact euro cents', () => {
  const metrics = reportMetrics(report(), euro)
  assert.deepEqual(metrics.map((metric) => metric.key), ['orders', 'revenue', 'preparation', 'late'])
  assert.deepEqual(metrics.map((metric) => metric.value), ['12', '€34.50', '15 min 5 sec', '2'])
  assert.match(metrics[1].detail, /paid amounts/i)
  assert.match(metrics[3].detail, /estimated ready time/i)

  const emptyMetrics = reportMetrics(report({ summary: { orders: 0, collected_revenue_cents: 0, average_preparation_seconds: null, late_ready_orders: 0, cancelled_orders: 0, rejected_orders: 0 } }), euro)
  assert.deepEqual(emptyMetrics.map((metric) => metric.value), ['0', '€0.00', '—', '0'])
})

test('renders the top-five ranking with real quantities and proportional bars', () => {
  const rows = reportProductRows(report().top_products)
  assert.deepEqual(rows.map((row) => [row.rank, row.product_name, row.quantity, row.share]), [
    [1, 'Historical soup', 8, 100],
    [2, 'Grilled plate', 5, 63],
    [3, 'Lemonade', 4, 50],
  ])
  assert.deepEqual(reportProductRows([]), [])
})

test('distinguishes loading, error, empty and ready page states', () => {
  assert.equal(reportViewState(null, true, ''), 'loading')
  assert.equal(reportViewState(null, false, 'The API is unavailable.'), 'error')
  assert.equal(reportViewState(null, false, ''), 'loading')
  assert.equal(reportViewState(report({ summary: { orders: 0, collected_revenue_cents: 0, average_preparation_seconds: null, late_ready_orders: 0, cancelled_orders: 0, rejected_orders: 0 }, top_products: [] }), false, ''), 'empty')
  assert.equal(reportViewState(report(), false, ''), 'ready')
  assert.equal(reportViewState(report(), false, 'A refresh failed.'), 'ready')
})
