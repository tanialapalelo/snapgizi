import type { ReactNode } from 'react'
import { Cookie, Moon, Plus, Sun, Sunrise, type LucideIcon } from 'lucide-react'
import type { Meal, Slot } from './api'
import { MealRowBody } from './MealFacts'
import { bySlot } from './meals'

const slotIcons: Record<Slot, LucideIcon> = { breakfast: Sunrise, lunch: Sun, dinner: Moon, snack: Cookie }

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
// them under its kcal; one without is a single dashed row you can tap to add.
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
        const Icon = slotIcons[g.slot]
        const icon = (
          <span className="chip-icon" aria-hidden="true">
            <Icon size={18} strokeWidth={2} />
          </span>
        )
        if (g.meals.length === 0) {
          return (
            <section key={g.slot} aria-label={g.label} data-slot={g.slot} className="slot">
              {onAdd ? (
                <button type="button" className="slot-empty" onClick={() => onAdd(g.slot)}>
                  {icon}
                  <span className="slot-empty-text">
                    <strong>{g.label}</strong>
                    <span>Nothing yet, tap to add</span>
                  </span>
                  <Plus size={24} strokeWidth={2} aria-hidden="true" />
                </button>
              ) : (
                <p className="slot-empty">
                  {icon}
                  <span className="slot-empty-text">
                    <strong>{g.label}</strong>
                    <span>Nothing logged</span>
                  </span>
                </p>
              )}
            </section>
          )
        }
        return (
          <section key={g.slot} aria-label={g.label} data-slot={g.slot} className="slot">
            <header className="slot-head">
              {icon}
              <h3>{g.label}</h3>
              <span className="slot-kcal">{g.kcal} kcal</span>
              {onAdd && (
                <button type="button" className="slot-add" aria-label={`Add ${g.label.toLowerCase()}`} onClick={() => onAdd(g.slot)}>
                  <Plus size={24} strokeWidth={2} aria-hidden="true" />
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
