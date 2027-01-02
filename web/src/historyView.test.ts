import { describe, expect, it } from 'vitest'
import { monthName, rangeFor, shiftMonth, summarize } from './historyView'

const day = (date: string, kcal: number, meals = 1) => ({ date, meals, totals: { kcal, protein_g: 0, carbs_g: 0, fat_g: 0 } })

describe('rangeFor', () => {
  // Sunday 20 December 2026, 12:00 in Jakarta.
  const sunday = new Date('2026-12-20T05:00:00Z')

  it('runs this week from Monday to Sunday and last week the seven days before', () => {
    expect(rangeFor('this-week', sunday, 'Asia/Jakarta')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(rangeFor('last-week', sunday, 'Asia/Jakarta')).toEqual({ from: '2026-12-07', to: '2026-12-13' })
  })

  it('runs this month from the 1st to its last day', () => {
    expect(rangeFor('month', sunday, 'Asia/Jakarta')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(rangeFor('month', new Date('2026-02-10T00:00:00Z'), 'Asia/Jakarta')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })

  it('uses the local day just after midnight, not the UTC day', () => {
    // 17:30 UTC on Sunday 20 Dec is 00:30 on Monday 21 Dec in Jakarta: a new week.
    const justAfterMidnight = new Date('2026-12-20T17:30:00Z')
    expect(rangeFor('this-week', justAfterMidnight, 'Asia/Jakarta')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(rangeFor('this-week', justAfterMidnight, 'UTC')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    // 17:30 UTC on 31 Dec is already January in Jakarta.
    expect(rangeFor('month', new Date('2026-12-31T17:30:00Z'), 'Asia/Jakarta')).toEqual({ from: '2027-01-01', to: '2027-01-31' })
  })
})

describe('months', () => {
  it('steps over a year and covers the chosen month, leap days too', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(monthName('2026-12')).toBe('December 2026')
    expect(rangeFor('month', new Date('2026-12-20T05:00:00Z'), 'Asia/Jakarta', '2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
  })
})

describe('summarize', () => {
  const days = [day('2026-12-20', 1800), day('2026-12-19', 1000), day('2026-12-10', 2000)]

  it('keeps the days inside the range and averages the days that have meals', () => {
    const s = summarize(days, { from: '2026-12-14', to: '2026-12-20' }, 2000)
    expect(s.days.map((d) => d.date)).toEqual(['2026-12-20', '2026-12-19'])
    expect(s.average).toBe(1400)
    expect(s.percent).toBe(70)
  })

  it('lists a day with only workouts but leaves it out of the average', () => {
    const only = { date: '2026-12-18', meals: 0, totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } }
    const s = summarize([...days.slice(0, 2), only], { from: '2026-12-14', to: '2026-12-20' }, 2000)
    expect(s.days.map((d) => d.date)).toEqual(['2026-12-20', '2026-12-19', '2026-12-18'])
    expect(s.average).toBe(1400)
    expect(s.percent).toBe(70)
  })

  it('has no average for a range with no meals', () => {
    expect(summarize(days, { from: '2026-11-01', to: '2026-11-07' }, 2000)).toEqual({ days: [], average: null, percent: null })
  })
})
