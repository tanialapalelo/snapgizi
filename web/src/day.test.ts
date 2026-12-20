import { describe, expect, it } from 'vitest'
import { formatDay, weekOf } from './day'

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
