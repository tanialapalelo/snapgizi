import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { Meal, Slot } from './api'
import { MealRowBody } from './MealFacts'
import { bySlot } from './meals'

type Props = {
  meals: Meal[]
  timezone: string
  /** starts adding a meal to a slot; leave out where a meal cannot be added (a past day) */
  onAdd?: (slot: Slot) => void
  /** a whole `<li>` for a meal, when its row has more to do (History edits and deletes) */
  renderMeal?: (meal: Meal) => ReactNode
  /** the first response has not arrived: quiet placeholders instead of "Nothing yet" rows */
  loading?: boolean
}

// Breakfast, lunch, dinner and snack, always all four. A slot with meals lists
// them under its kcal; one without is a single line, its name and "+ Add".
export function SlotSections({ meals, timezone, onAdd, renderMeal, loading }: Props) {
  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading meals" className="slots-loading">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="slot-skeleton" aria-hidden="true" />
        ))}
      </div>
    )
  }
  return (
    <>
      {bySlot(meals).map((g) => {
        if (g.meals.length === 0) {
          return (
            <section key={g.slot} aria-label={g.label} data-slot={g.slot} className="slot">
              {onAdd ? (
                <button type="button" className="slot-empty" onClick={() => onAdd(g.slot)}>
                  <span className="slot-name">{g.label}</span>
                  <span className="slot-empty-add">+ Add</span>
                </button>
              ) : (
                <p className="slot-empty">
                  <span className="slot-name">{g.label}</span>
                  <span className="slot-empty-note">Nothing logged</span>
                </p>
              )}
            </section>
          )
        }
        return (
          <section key={g.slot} aria-label={g.label} data-slot={g.slot} className="slot">
            <header className="slot-head">
              <h2>{g.label}</h2>
              <span className="slot-kcal">{g.kcal} kcal</span>
              {onAdd && (
                <button type="button" className="slot-add" aria-label={`Add to ${g.label}`} onClick={() => onAdd(g.slot)}>
                  <Plus size={20} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </header>
            <ul>
              {g.meals.map((m) =>
                renderMeal ? (
                  renderMeal(m)
                ) : (
                  <li key={m.id} className="meal-row">
                    <MealRowBody meal={m} timezone={timezone} />
                  </li>
                ),
              )}
            </ul>
          </section>
        )
      })}
    </>
  )
}
