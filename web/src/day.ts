/** "Sunday 20 December": the day as the user lives it, in their own timezone. */
export function formatDay(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).formatToParts(at)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

/** Monday to Sunday of the week that holds `at`, as local dates in `timeZone`. */
export function weekOf(at: Date, timeZone: string): { date: string; weekday: string; day: string; label: string }[] {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone }).format(at) // YYYY-MM-DD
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
