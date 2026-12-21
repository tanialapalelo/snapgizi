import { describe, expect, it } from 'vitest'
import { dayNumber, formatDate, formatDay, formatTime, localDate, weekOf, weekdayName } from './day'

describe('formatDay', () => {
  it("names the user's local day, not the UTC day", () => {
    // 20 Dec 2026, 18:30 UTC is already 21 Dec in Jakarta (UTC+7).
    const at = new Date(Date.UTC(2026, 11, 20, 18, 30))
    expect(formatDay(at, 'Asia/Jakarta')).toBe('Monday 21 December')
    expect(formatDay(at, 'Europe/London')).toBe('Sunday 20 December')
  })
})

describe('weekOf', () => {
  it('runs Monday to Sunday around a local date', () => {
    // 20:00 UTC on Saturday 19 December is already Sunday 20 December in Jakarta.
    const week = weekOf(new Date('2026-12-19T20:00:00Z'), 'Asia/Jakarta')
    expect(week.map((d) => d.date)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
    ])
  })
})

describe('local dates', () => {
  it('reads a YYYY-MM-DD as the same calendar day, whatever the zone', () => {
    expect(formatDate('2026-12-20')).toBe('Sunday 20 December')
    expect(weekdayName('2026-12-20')).toBe('Sunday')
    expect(dayNumber('2026-12-05')).toBe('5')
  })

  it('finds the local date and clock time around midnight', () => {
    // 17:30 UTC on 19 Dec is 00:30 on 20 Dec in Jakarta.
    const at = new Date('2026-12-19T17:30:00Z')
    expect(localDate(at, 'Asia/Jakarta')).toBe('2026-12-20')
    expect(localDate(at, 'UTC')).toBe('2026-12-19')
    expect(formatTime(at.toISOString(), 'Asia/Jakarta')).toBe('00:30')
  })
})
