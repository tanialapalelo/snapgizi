import { Pencil, Plus } from 'lucide-react'
import { thumbnailUrl, type Meal, type Slot } from './api'
import { formatTime } from './day'
import { MealThumb } from './MealFacts'
import { bySlot } from './meals'

type Props = {
  meals: Meal[]
  timezone: string
  /** the first response has not arrived: quiet placeholders instead of empty slots */
  loading?: boolean
  /** starts adding a meal, on a slot when an empty one was tapped */
  onAdd: (slot?: Slot) => void
  onEdit: (id: string) => void
}

// A card per meal in the order of the day, then a dashed row for each slot that
// is still empty.
export function MealCards({ meals, timezone, loading, onAdd, onEdit }: Props) {
  const groups = bySlot(meals)
  return (
    <section aria-labelledby="meals-title" className="meals">
      <header className="section-head">
        <h2 id="meals-title">Meals</h2>
        <button type="button" onClick={() => onAdd()}>
          Add by hand
          <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>
      {loading ? (
        <div role="status" aria-busy="true" aria-label="Loading meals" className="meal-cards">
          {[0, 1, 2].map((i) => (
            <div key={i} className="meal-skeleton" aria-hidden="true" />
          ))}
        </div>
      ) : (
        <ul className="meal-cards">
          {groups.flatMap((g) => g.meals.map((m) => <MealCard key={m.id} meal={m} slot={g.label} timezone={timezone} onEdit={() => onEdit(m.id)} />))}
          {groups
            .filter((g) => g.meals.length === 0)
            .map((g) => (
              <li key={g.slot}>
                <button type="button" className="dashed" aria-label={`Add to ${g.label}`} onClick={() => onAdd(g.slot)}>
                  {g.label}
                  <Plus size={20} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </li>
            ))}
        </ul>
      )}
    </section>
  )
}

// One meal: the text edits it, the photo opens large. The card takes its colour
// from a blurred copy of that photo.
function MealCard({ meal: m, slot, timezone, onEdit }: { meal: Meal; slot: string; timezone: string; onEdit: () => void }) {
  return (
    <li className="meal-card">
      {m.has_thumbnail && <span className="meal-glow" aria-hidden="true" style={{ backgroundImage: `url(${thumbnailUrl(m.id)})` }} />}
      <button type="button" className="meal-text" aria-label={`Edit ${m.name}`} onClick={onEdit}>
        <span className="meal-when">
          {slot} {formatTime(m.eaten_at, timezone)} <span aria-hidden="true">•</span> <b>{m.kcal} kcal</b>
        </span>
        <span className="meal-name">{m.name}</span>
        <span className="meal-grams">
          <span data-macro="carbs">{Math.round(m.carbs_g)}g carbs</span>
          <span data-macro="protein">{Math.round(m.protein_g)}g protein</span>
          <span data-macro="fat">{Math.round(m.fat_g)}g fat</span>
        </span>
      </button>
      {m.has_thumbnail && <MealThumb meal={m} />}
    </li>
  )
}
