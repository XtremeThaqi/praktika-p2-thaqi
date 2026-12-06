// One way to show times across Sofra, for customers and staff alike:
// 24-hour clock in the restaurant's timezone (Europe/Belgrade for every
// branch today), the time alone for today, "Tomorrow 10:30" for tomorrow
// and a short date ("4 Dec, 19:37") for any other day. No imports, so unit
// tests can load it.

export const SOFRA_TIME_ZONE = 'Europe/Belgrade'

type Moment = string | number | Date | null | undefined

function toDate(value: Moment): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function zoneOrDefault(timeZone?: string | null): string {
  if (!timeZone) return SOFRA_TIME_ZONE
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone })
    return timeZone
  } catch {
    return SOFRA_TIME_ZONE
  }
}

/** Calendar day (YYYY-MM-DD) of a moment in a timezone. */
function dayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(date)
}

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000)
}

/** "15:21": 24-hour clock, no seconds. Null when the value is missing or invalid. */
export function formatTime(value: Moment, timeZone?: string | null): string | null {
  const date = toDate(value)
  if (!date) return null
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zoneOrDefault(timeZone) }).format(date)
}

/** "6 Dec 2026", for dates without a time (account created, restaurant approved). */
export function formatDate(value: Moment, timeZone?: string | null): string | null {
  const date = toDate(value)
  if (!date) return null
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: zoneOrDefault(timeZone) }).format(date)
}

/**
 * "15:21" today, "Tomorrow 10:30" tomorrow, "4 Dec, 19:37" on any other day
 * of this year and "4 Dec 2025, 19:37" in another year. Days are counted in
 * the restaurant's timezone. Null when the value is missing or invalid.
 */
export function formatWhen(value: Moment, timeZone?: string | null, now: Moment = new Date()): string | null {
  const date = toDate(value)
  if (!date) return null
  const zone = zoneOrDefault(timeZone)
  const time = formatTime(date, zone) as string
  const reference = toDate(now)
  if (!reference) return time
  const target = dayKey(date, zone)
  const today = dayKey(reference, zone)
  const offset = daysBetween(today, target)
  if (offset === 0) return time
  if (offset === 1) return `Tomorrow ${time}`
  const sameYear = target.slice(0, 4) === today.slice(0, 4)
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: zone }).format(date)
  return `${day}, ${time}`
}

/** formatWhen for use after other words: "Due tomorrow 10:30", "Scheduled for 15:30". */
export function formatWhenInSentence(value: Moment, timeZone?: string | null, now: Moment = new Date()): string | null {
  const when = formatWhen(value, timeZone, now)
  return when ? when.replace(/^Tomorrow /, 'tomorrow ') : null
}
