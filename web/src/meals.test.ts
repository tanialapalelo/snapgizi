import { describe, expect, it } from 'vitest'
import type { Meal } from './api'
import { bySlot, slotForHour } from './meals'

const meal = (id: string, slot: Meal['slot']): Meal => ({
  id, slot, name: id, kcal: 1, protein_g: 1, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, origin: null, items: [],
})

describe('bySlot', () => {
  it('always lists the four slots in the order of the day, keeping meal order', () => {
    const groups = bySlot([meal('a', 'snack'), meal('b', 'breakfast'), meal('c', 'snack')])
    expect(groups.map((g) => [g.label, g.meals.map((m) => m.id)])).toEqual([
      ['Breakfast', ['b']],
      ['Lunch', []],
      ['Dinner', []],
      ['Snack', ['a', 'c']],
    ])
  })

  it('adds up to the day total: the slots kcal sum to every meal kcal', () => {
    const at = (id: string, slot: Meal['slot'], kcal: number): Meal => ({ ...meal(id, slot), kcal })
    const groups = bySlot([at('a', 'breakfast', 350), at('b', 'lunch', 620), at('c', 'lunch', 180), at('d', 'snack', 95)])
    expect(groups.map((g) => g.kcal)).toEqual([350, 800, 0, 95])
    expect(groups.reduce((sum, g) => sum + g.kcal, 0)).toBe(1245)
  })
})

describe('slotForHour', () => {
  it.each([
    [4, 'snack'], [5, 'breakfast'], [9, 'breakfast'], [10, 'lunch'], [14, 'lunch'],
    [15, 'snack'], [17, 'dinner'], [21, 'dinner'], [22, 'snack'],
  ] as const)('hour %i is %s', (hour, slot) => {
    expect(slotForHour(hour)).toBe(slot)
  })
})
