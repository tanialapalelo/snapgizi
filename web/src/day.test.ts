import { describe, expect, it } from 'vitest'
import { formatDay } from './day'

describe('formatDay', () => {
  it("names the user's local day, not the UTC day", () => {
    // 20 Dec 2026, 18:30 UTC is already 21 Dec in Jakarta (UTC+7).
    const at = new Date(Date.UTC(2026, 11, 20, 18, 30))
    expect(formatDay(at, 'Asia/Jakarta')).toBe('Monday 21 December')
    expect(formatDay(at, 'Europe/London')).toBe('Sunday 20 December')
  })
})
