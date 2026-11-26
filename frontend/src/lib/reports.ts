export type ReportBranch = { id: number; name: string; timezone: string }

export type ReportRange = {
  from: string
  to: string
  timezone: string
  from_utc: string
  to_exclusive_utc: string
}

export type ReportSummary = {
  orders: number
  collected_revenue_cents: number
  average_preparation_seconds: number | null
  late_ready_orders: number
  cancelled_orders: number
  rejected_orders: number
}

export type ReportProduct = { product_name: string; quantity: number }

export type BranchReport = {
  branch: ReportBranch
  range: ReportRange
  summary: ReportSummary
  top_products: ReportProduct[]
}

export type ReportMetric = { key: string; label: string; value: string; detail: string }
export type ReportProductRow = ReportProduct & { rank: number; share: number }
export type ReportViewState = 'loading' | 'error' | 'empty' | 'ready'

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidReportDate(value: string): boolean {
  const match = DATE_KEY.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function validateReportRange(from: string, to: string): string | null {
  if (!isValidReportDate(from) || !isValidReportDate(to)) return 'Choose valid start and end dates in YYYY-MM-DD format.'
  if (from > to) return 'The start date must be on or before the end date.'
  return null
}

export function dateKeyInTimeZone(timeZone: string, nowMs: number): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function shiftDateKey(value: string, days: number): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

/** The reports page opens with the current day and the six preceding days in the branch timezone. */
export function defaultReportRange(timeZone: string, nowMs = Date.now()): { from: string; to: string } {
  const to = dateKeyInTimeZone(timeZone, nowMs)
  return { from: shiftDateKey(to, -6), to }
}

export function formatPreparationDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—'
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return `${total} sec`
  const minutes = Math.floor(total / 60)
  const remainder = total % 60
  return remainder === 0 ? `${minutes} min` : `${minutes} min ${remainder} sec`
}

export function reportMetrics(report: BranchReport, formatEuro: (cents: number) => string): ReportMetric[] {
  const { summary } = report
  return [
    {
      key: 'orders',
      label: 'Orders placed',
      value: String(summary.orders),
      detail: 'All orders created in the selected period, including cancelled and rejected orders.',
    },
    {
      key: 'revenue',
      label: 'Collected revenue',
      value: formatEuro(summary.collected_revenue_cents),
      detail: 'Actual paid amounts received in the period; cancelled and rejected orders are excluded.',
    },
    {
      key: 'preparation',
      label: 'Average preparation',
      value: formatPreparationDuration(summary.average_preparation_seconds),
      detail: 'From preparation start to the first recorded ready transition.',
    },
    {
      key: 'late',
      label: 'Late ready orders',
      value: String(summary.late_ready_orders),
      detail: 'Orders marked ready after their confirmed estimated ready time.',
    },
  ]
}

export function reportProductRows(products: ReportProduct[]): ReportProductRow[] {
  const highest = products.reduce((max, product) => Math.max(max, product.quantity), 0)
  return products.map((product, index) => ({
    ...product,
    rank: index + 1,
    share: highest > 0 ? Math.round((product.quantity / highest) * 100) : 0,
  }))
}

export function reportViewState(report: BranchReport | null, loading: boolean, error: string): ReportViewState {
  if (loading && !report) return 'loading'
  if (!report) return error ? 'error' : 'loading'
  return report.summary.orders === 0 ? 'empty' : 'ready'
}
