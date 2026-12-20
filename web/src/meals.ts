import type { Meal, Slot } from './api'

export const slots: { slot: Slot; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' },
  { slot: 'lunch', label: 'Lunch' },
  { slot: 'dinner', label: 'Dinner' },
  { slot: 'snack', label: 'Snack' },
]

/** Meals grouped by slot in the order of the day; slots with no meals are left out. */
export function groupBySlot(meals: Meal[]): { slot: Slot; label: string; meals: Meal[] }[] {
  return slots
    .map((s) => ({ ...s, meals: meals.filter((m) => m.slot === s.slot) }))
    .filter((g) => g.meals.length > 0)
}

/** The slot a meal probably belongs to at this hour (0 to 23, local time). */
export function slotForHour(hour: number): Slot {
  if (hour >= 5 && hour < 10) return 'breakfast'
  if (hour >= 10 && hour < 15) return 'lunch'
  if (hour >= 17 && hour < 22) return 'dinner'
  return 'snack'
}
