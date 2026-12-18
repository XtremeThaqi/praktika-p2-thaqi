import type { PublicOpeningHour } from './public-menu'

type OpeningHour = Pick<PublicOpeningHour, 'weekday' | 'opens_at' | 'closes_at' | 'closes_next_day'>

const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const shortWeekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export type HoursGroup = {
  weekdays: number[]
  /** Full words for screen readers: "Monday–Friday", "Saturday and Sunday". */
  label: string
  /** What is shown: "Mon–Fri", "Sat–Sun", "Every day". */
  shortLabel: string
  ranges: string
}

export type OpeningState = {
  state: 'open' | 'closed' | 'unknown'
  label: string
  closesAt: string | null
}

export function weekdayLabel(weekday: number): string {
  return weekdayNames[weekday - 1] ?? `Day ${weekday}`
}

/** A shift from midnight to the end of the day, stored as 00:00–23:59 or 00:00–00:00 next day. */
export function coversWholeDay(hour: Pick<OpeningHour, 'opens_at' | 'closes_at' | 'closes_next_day'>): boolean {
  return hour.opens_at === '00:00' && (hour.closes_at === '23:59' || (hour.closes_at === '00:00' && hour.closes_next_day))
}

function openLabel(hour: OpeningHour): string {
  return coversWholeDay(hour) ? 'Open 24 hours' : `Open now · until ${hour.closes_at}`
}

export function hourRangeLabel(hour: OpeningHour): string {
  // Display only: a whole-day shift reads as "24 hours" rather than 00:00–23:59.
  if (coversWholeDay(hour)) return '24 hours'
  return `${hour.opens_at}–${hour.closes_at}${hour.closes_next_day ? ' next day' : ''}`
}

function sortedHours(hours: OpeningHour[]): OpeningHour[] {
  return [...hours].sort((left, right) => left.opens_at.localeCompare(right.opens_at))
}

function hoursSignature(hours: OpeningHour[]): string {
  return sortedHours(hours).map(hourRangeLabel).join('|')
}

function dayRunLabel(days: number[]): string {
  if (days.length === 7) return 'Every day'
  if (days.length === 1) return weekdayLabel(days[0])
  if (days.length === 2) return `${weekdayLabel(days[0])} and ${weekdayLabel(days[1])}`
  return `${weekdayLabel(days[0])}–${weekdayLabel(days[days.length - 1])}`
}

function shortDayRunLabel(days: number[]): string {
  if (days.length === 7) return 'Every day'
  const name = (weekday: number) => shortWeekdayNames[weekday - 1] ?? `Day ${weekday}`
  if (days.length === 1) return name(days[0])
  return `${name(days[0])}–${name(days[days.length - 1])}`
}

/** True when at least one weekday has no opening record, so "Days not listed are closed" applies. */
export function hasUnlistedWeekday(hours: Array<Pick<OpeningHour, 'weekday'>>): boolean {
  const listed = new Set(hours.map((hour) => hour.weekday))
  return [1, 2, 3, 4, 5, 6, 7].some((weekday) => !listed.has(weekday))
}

/** The browser's own timezone, or null when it cannot be read. */
export function viewerTimeZone(): string | null {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}

function wallClock(moment: Date, timeZone: string): string | null {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(moment)
  } catch {
    return null
  }
}

/**
 * Show the branch's timezone only when the viewer's clock differs from it:
 * a zone with another name but the same time all year (Europe/Budapest for
 * a Kosovo browser) needs no note. Checked now, in winter and in summer.
 */
export function needsTimeZoneNote(branchTimeZone: string, viewer: string | null = viewerTimeZone(), now: Date = new Date()): boolean {
  if (!branchTimeZone) return false
  if (!viewer) return true
  if (viewer === branchTimeZone) return false
  const year = now.getUTCFullYear()
  return [now, new Date(Date.UTC(year, 0, 15, 12)), new Date(Date.UTC(year, 6, 15, 12))]
    .some((moment) => { const here = wallClock(moment, viewer); return here === null || here !== wallClock(moment, branchTimeZone) })
}

/**
 * Collapse adjacent days that share exactly the same opening records.
 * Only identical records are grouped; differing shifts stay separate.
 */
export function groupOpeningHours(hours: OpeningHour[]): HoursGroup[] {
  const byDay = new Map<number, OpeningHour[]>()
  for (const hour of hours) {
    const list = byDay.get(hour.weekday) ?? []
    list.push(hour)
    byDay.set(hour.weekday, list)
  }

  const days: Array<{ weekday: number; signature: string; ranges: string } | null> = []
  for (let weekday = 1; weekday <= 7; weekday += 1) {
    const entries = byDay.get(weekday)
    days.push(entries?.length
      ? { weekday, signature: hoursSignature(entries), ranges: sortedHours(entries).map(hourRangeLabel).join(', ') }
      : null)
  }

  const groups: HoursGroup[] = []
  let index = 0
  while (index < days.length) {
    const current = days[index]
    if (!current) { index += 1; continue }
    const weekdays = [current.weekday]
    let end = index + 1
    while (end < days.length && days[end] && days[end]!.signature === current.signature) {
      weekdays.push(days[end]!.weekday)
      end += 1
    }
    groups.push({ weekdays, label: dayRunLabel(weekdays), shortLabel: shortDayRunLabel(weekdays), ranges: current.ranges })
    index = end
  }
  return groups
}

function zonedParts(now: Date, timeZone: string): { weekday: number; minutes: number } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now)
    const find = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
    const weekday = weekdayNames.indexOf(find('weekday')) + 1
    const hour = Number(find('hour'))
    const minute = Number(find('minute'))
    if (weekday < 1 || !Number.isInteger(hour) || !Number.isInteger(minute)) return null
    return { weekday, minutes: hour * 60 + minute }
  } catch {
    return null
  }
}

function toMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

/** A shift's end in minutes after its opening day's midnight. A same-day close of 23:59 lasts until midnight. */
function shiftEnd(hour: OpeningHour, closes: number): number {
  if (hour.closes_next_day) return closes + 24 * 60
  return closes === 23 * 60 + 59 ? 24 * 60 : closes
}

/**
 * Work out whether a branch is open from its saved records and timezone.
 * The result stays "unknown" rather than guessing when records are absent or
 * the timezone cannot be interpreted.
 *
 * The backend's OpeningSchedule::isOpenAt follows the same rules (the "open now"
 * filter); tests/restaurant-hours-parity.test.mjs runs both against one set of cases.
 */
export function openingState(hours: OpeningHour[], timeZone: string, now: Date = new Date()): OpeningState {
  if (hours.length === 0 || !timeZone) return { state: 'unknown', label: 'Hours not listed', closesAt: null }
  const local = zonedParts(now, timeZone)
  if (!local) return { state: 'unknown', label: 'Hours not listed', closesAt: null }

  // Malformed records cannot prove the branch is closed, so only interpret a
  // schedule once at least one record has a real weekday and time range.
  const parsed = hours
    .filter((hour) => Number.isInteger(hour.weekday) && hour.weekday >= 1 && hour.weekday <= 7)
    .map((hour) => ({ hour, opens: toMinutes(hour.opens_at), closes: toMinutes(hour.closes_at) }))
    .filter((entry): entry is { hour: OpeningHour; opens: number; closes: number } => entry.opens !== null && entry.closes !== null)
  if (parsed.length === 0) return { state: 'unknown', label: 'Hours not listed', closesAt: null }

  const todaysHours = parsed
    .filter((entry) => entry.hour.weekday === local.weekday)
    .sort((left, right) => left.opens - right.opens)
  for (const { hour, opens, closes } of todaysHours) {
    const close = shiftEnd(hour, closes)
    if (local.minutes >= opens && local.minutes < close) {
      return { state: 'open', label: openLabel(hour), closesAt: hour.closes_at }
    }
  }

  // Yesterday's overnight shift can still cover the early hours of today.
  const previousWeekday = local.weekday === 1 ? 7 : local.weekday - 1
  const overnight = parsed
    .filter((entry) => entry.hour.weekday === previousWeekday && entry.hour.closes_next_day)
    .sort((left, right) => left.opens - right.opens)
  for (const { hour, opens, closes } of overnight) {
    const laterMinutes = local.minutes + 24 * 60
    if (laterMinutes >= opens && laterMinutes < closes + 24 * 60) {
      return { state: 'open', label: openLabel(hour), closesAt: hour.closes_at }
    }
  }

  return { state: 'closed', label: 'Closed now', closesAt: null }
}

export type NextOpening = {
  /** The branch's local day it opens, as YYYY-MM-DD. */
  date: string
  /** The local opening time, "HH:MM". */
  time: string
  /** 0 = later today, 1 = tomorrow, up to 7. */
  daysAhead: number
  weekday: number
}

function zonedDate(now: Date, timeZone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
    const find = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
    return `${find('year')}-${find('month')}-${find('day')}`
  } catch {
    return null
  }
}

/** A YYYY-MM-DD calendar date moved by whole days, without any timezone involved. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const moved = new Date(Date.UTC(year, month - 1, day + days))
  return moved.toISOString().slice(0, 10)
}

/**
 * When a closed branch next opens: the first shift that starts later today, or
 * on one of the following seven days. Null when the hours or timezone cannot be
 * read, or no shift is listed at all.
 */
export function nextOpening(hours: OpeningHour[], timeZone: string, now: Date = new Date()): NextOpening | null {
  if (hours.length === 0 || !timeZone) return null
  const local = zonedParts(now, timeZone)
  const today = zonedDate(now, timeZone)
  if (!local || !today) return null
  const starts = hours
    .filter((hour) => Number.isInteger(hour.weekday) && hour.weekday >= 1 && hour.weekday <= 7)
    .map((hour) => ({ weekday: hour.weekday, time: hour.opens_at, opens: toMinutes(hour.opens_at) }))
    .filter((entry): entry is { weekday: number; time: string; opens: number } => entry.opens !== null)
  for (let daysAhead = 0; daysAhead <= 7; daysAhead += 1) {
    const weekday = ((local.weekday - 1 + daysAhead) % 7) + 1
    const first = starts
      .filter((entry) => entry.weekday === weekday && (daysAhead > 0 || entry.opens > local.minutes))
      .sort((left, right) => left.opens - right.opens)[0]
    if (first) return { date: addDays(today, daysAhead), time: first.time, daysAhead, weekday }
  }
  return null
}

/** "opens 11:00", "opens tomorrow 11:00" or "opens Monday 11:00". */
export function nextOpeningLabel(next: NextOpening): string {
  if (next.daysAhead === 0) return `opens ${next.time}`
  if (next.daysAhead === 1) return `opens tomorrow ${next.time}`
  return `opens ${weekdayLabel(next.weekday)} ${next.time}`
}
