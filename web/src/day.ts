/** "Sunday 20 December": the day as the user lives it, in their own timezone. */
export function formatDay(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).formatToParts(at)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

/** The local date (YYYY-MM-DD) of `at` in `timeZone`. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(at)
}

/** How far back a forgotten meal can be added; the server has the same limit. */
const maxDaysBack = 365

/** The first and last day a meal can be added to, for a date field; `own` is the day it is on already, however old. */
export function addableDays(today: string, own = today): { min: string; max: string } {
  const min = new Date(Date.parse(today) - maxDaysBack * 86_400_000).toISOString().slice(0, 10)
  return { min: own && own < min ? own : min, max: today }
}

// A YYYY-MM-DD string is already a local day: read it as that calendar date in UTC so no zone shifts it.
function calendarDate(date: string): Date {
  return new Date(`${date}T12:00:00Z`)
}

/** "Sunday 20 December" for a local date such as 2026-12-20. */
export function formatDate(date: string): string {
  return formatDay(calendarDate(date), 'UTC')
}

/** "Sunday" for a local date. */
export function weekdayName(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(calendarDate(date))
}

/** The day of the month, "20", for a local date. */
export function dayNumber(date: string): string {
  return String(Number(date.slice(8, 10)))
}

/** "13:05": the clock time of a meal in the user's timezone. */
export function formatTime(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(new Date(at))
}

/** Monday to Sunday of the week that holds `at`, as local dates in `timeZone`. */
export function weekOf(at: Date, timeZone: string): { date: string; weekday: string; day: string; label: string }[] {
  const ymd = localDate(at, timeZone)
  const [y = 0, m = 1, d = 1] = ymd.split('-').map(Number)
  // Pure calendar arithmetic in UTC: only the date matters from here.
  const today = new Date(Date.UTC(y, m - 1, d))
  const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000)
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday.getTime() + i * 86_400_000)
    return {
      date: date.toISOString().slice(0, 10),
      weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'narrow', timeZone: 'UTC' }).format(date),
      day: String(date.getUTCDate()),
      label: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date),
    }
  })
}
