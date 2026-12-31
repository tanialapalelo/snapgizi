import type { DayTotals } from './api'
import { localDate } from './day'

export type HistoryFilter = 'this-week' | 'last-week' | 'this-month'

export const filters: { filter: HistoryFilter; label: string }[] = [
  { filter: 'this-week', label: 'This week' },
  { filter: 'last-week', label: 'Last week' },
  { filter: 'this-month', label: 'This month' },
]

/** First and last local date (YYYY-MM-DD, both included) of a filter. */
export type DateRange = { from: string; to: string }

const DAY_MS = 86_400_000

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** The dates a filter covers, counted in the user's local days (never UTC days). */
export function rangeFor(filter: HistoryFilter, at: Date, timeZone: string): DateRange {
  const [y = 0, m = 1, d = 1] = localDate(at, timeZone).split('-').map(Number)
  const today = Date.UTC(y, m - 1, d)
  if (filter === 'this-month') {
    return { from: iso(Date.UTC(y, m - 1, 1)), to: iso(Date.UTC(y, m, 0)) }
  }
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS
  const start = filter === 'this-week' ? monday : monday - 7 * DAY_MS
  return { from: iso(start), to: iso(start + 6 * DAY_MS) }
}

/** Every date of a range, oldest first. */
export function datesOf({ from, to }: DateRange): string[] {
  const dates = []
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAY_MS) dates.push(iso(t))
  return dates
}

export type Summary = {
  /** the days inside the range that have meals or workouts, newest first */
  days: DayTotals[]
  /** kcal a day over the days that have meals, null when there are none */
  average: number | null
  /** the average as a whole percent of the kcal target */
  percent: number | null
}

export function summarize(days: DayTotals[], range: DateRange, targetKcal: number): Summary {
  const inRange = days.filter((d) => d.date >= range.from && d.date <= range.to)
  // days with only workouts are listed but are not part of the average
  const withMeals = inRange.filter((d) => d.meals > 0)
  if (withMeals.length === 0) return { days: inRange, average: null, percent: null }
  const average = Math.round(withMeals.reduce((sum, d) => sum + d.totals.kcal, 0) / withMeals.length)
  return { days: inRange, average, percent: targetKcal > 0 ? Math.round((average / targetKcal) * 100) : null }
}
