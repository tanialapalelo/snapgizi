import type { Meal, Slot } from './api'

export const slots: { slot: Slot; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' },
  { slot: 'lunch', label: 'Lunch' },
  { slot: 'dinner', label: 'Dinner' },
  { slot: 'snack', label: 'Snack' },
]

/** All four slots in the order of the day, each with its meals (maybe none) and their kcal. */
export function bySlot(meals: Meal[]): { slot: Slot; label: string; meals: Meal[]; kcal: number }[] {
  return slots.map((s) => {
    const inSlot = meals.filter((m) => m.slot === s.slot)
    return { ...s, meals: inSlot, kcal: inSlot.reduce((sum, m) => sum + m.kcal, 0) }
  })
}

/** The slot a meal probably belongs to at this hour (0 to 23, local time). */
export function slotForHour(hour: number): Slot {
  if (hour >= 5 && hour < 10) return 'breakfast'
  if (hour >= 10 && hour < 15) return 'lunch'
  if (hour >= 17 && hour < 22) return 'dinner'
  return 'snack'
}
