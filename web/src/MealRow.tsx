import { AddMeal } from './AddMeal'
import { EditItems } from './EditItems'
import type { Meal } from './api'
import { MealRowBody } from './MealFacts'

type Props = {
  meal: Meal
  timezone: string
  editing: boolean
  onEdit: () => void
  onEdited: () => void
  onCancelEdit: () => void
  /** delete controls, for screens that offer them (History) */
  confirming?: boolean
  onAskDelete?: () => void
  onCancelDelete?: () => void
  onDelete?: () => void
}

// A meal's `<li>`: tap the row to edit it in place. Where deleting is offered,
// Delete sits under the meal, apart from the row's own tap target.
export function MealRow(p: Props) {
  const m = p.meal
  if (p.editing) {
    return (
      <li>
        {m.items.length > 1 ? (
          <EditItems meal={m} onSaved={p.onEdited} onCancel={p.onCancelEdit} />
        ) : (
          <AddMeal meal={m} onSaved={p.onEdited} onCancel={p.onCancelEdit} />
        )}
      </li>
    )
  }
  return (
    <li className="meal-row">
      <MealRowBody meal={m} timezone={p.timezone} onEdit={p.onEdit} />
      {p.onAskDelete &&
        (p.confirming ? (
          <span role="alertdialog" aria-label={`Delete ${m.name}?`} className="row-actions">
            <span>Delete {m.name}?</span>
            <button type="button" className="button-text" onClick={p.onDelete}>
              Yes, delete
            </button>
            <button type="button" className="button-text" onClick={p.onCancelDelete}>
              Keep it
            </button>
          </span>
        ) : (
          <span className="row-actions">
            <button type="button" className="button-text" onClick={p.onAskDelete}>
              Delete
            </button>
          </span>
        ))}
    </li>
  )
}
