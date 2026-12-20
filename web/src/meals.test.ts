import { describe, expect, it } from 'vitest'
import type { Meal } from './api'
import { groupBySlot, slotForHour } from './meals'

const meal = (id: string, slot: Meal['slot']): Meal => ({
  id, slot, name: id, kcal: 1, protein_g: 1, carbs_g: 0, fat_g: 0, eaten_at: '2026-12-19T08:00:00Z', has_thumbnail: false, items: [],
})

describe('groupBySlot', () => {
  it('orders slots by the day, keeps meal order and drops empty slots', () => {
    const groups = groupBySlot([meal('a', 'snack'), meal('b', 'breakfast'), meal('c', 'snack')])
    expect(groups.map((g) => [g.label, g.meals.map((m) => m.id)])).toEqual([
      ['Breakfast', ['b']],
      ['Snack', ['a', 'c']],
    ])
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
