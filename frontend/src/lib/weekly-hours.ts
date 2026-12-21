// Opening hours edited as one row per weekday. The API still takes a flat
// list of intervals; these helpers only regroup it. Pure, for unit tests.
import { coversWholeDay } from './restaurant-hours.ts'

export type HoursInterval = { weekday: number; opens_at: string; closes_at: string; closes_next_day: boolean }

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

const DEFAULT_SHIFT = { opens_at: '09:00', closes_at: '17:00' }

/** Midnight to midnight: exactly 24 hours, which the API accepts. */
export function allDay(weekday: number): HoursInterval {
  return { weekday, opens_at: '00:00', closes_at: '00:00', closes_next_day: true }
}

export function intervalsFor(intervals: HoursInterval[], weekday: number): HoursInterval[] {
  return intervals.filter((interval) => interval.weekday === weekday)
}

export function isAllDay(dayIntervals: HoursInterval[]): boolean {
  return dayIntervals.length === 1 && coversWholeDay(dayIntervals[0])
}

/** A shift that closes at or before it opens runs past midnight, so nobody has to tick "next day". */
export function withTimes(interval: HoursInterval, opensAt: string, closesAt: string): HoursInterval {
  return { ...interval, opens_at: opensAt, closes_at: closesAt, closes_next_day: closesAt <= opensAt }
}

/** Replaces one weekday's intervals and keeps the list in weekday order (not time order, so rows don't jump while typing). */
export function replaceDay(intervals: HoursInterval[], weekday: number, dayIntervals: HoursInterval[]): HoursInterval[] {
  return [...intervals.filter((interval) => interval.weekday !== weekday), ...dayIntervals.map((interval) => ({ ...interval, weekday }))]
    .sort((a, b) => a.weekday - b.weekday)
}

/** A second shift on the same day, for a break in the afternoon. The times stay editable. */
export function addShift(intervals: HoursInterval[], weekday: number): HoursInterval[] {
  return replaceDay(intervals, weekday, [...intervalsFor(intervals, weekday), { weekday, opens_at: '18:00', closes_at: '22:00', closes_next_day: false }])
}

export function setOpen(intervals: HoursInterval[], weekday: number, open: boolean): HoursInterval[] {
  return replaceDay(intervals, weekday, open ? [{ weekday, ...DEFAULT_SHIFT, closes_next_day: false }] : [])
}

export function setAllDay(intervals: HoursInterval[], weekday: number, on: boolean): HoursInterval[] {
  return replaceDay(intervals, weekday, [on ? allDay(weekday) : { weekday, ...DEFAULT_SHIFT, closes_next_day: false }])
}
