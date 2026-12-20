import { thumbnailUrl, type Meal } from './api'
import { formatAmount } from './nutrients'
import { PlateArt } from './PlateArt'

// The picture of a meal row: the scan's thumbnail, or the drawn plate for
// meals typed in by hand.
export function MealThumb({ meal }: { meal: Meal }) {
  return (
    <span className="meal-thumb">
      {meal.has_thumbnail ? <img src={thumbnailUrl(meal.id)} alt="" width={48} height={48} loading="lazy" /> : <PlateArt />}
    </span>
  )
}

// Protein, carbs and fat of a meal, each with its nutrient dot.
export function MealMacros({ meal }: { meal: Meal }) {
  const macros = [
    { macro: 'protein', letter: 'P', grams: meal.protein_g, label: 'protein' },
    { macro: 'carbs', letter: 'C', grams: meal.carbs_g, label: 'carbs' },
    { macro: 'fat', letter: 'F', grams: meal.fat_g, label: 'fat' },
  ]
  return (
    <span className="meal-macros">
      {macros.map((m) => (
        <span key={m.macro} data-macro={m.macro} aria-label={`${formatAmount(m.grams)} g ${m.label}`}>
          <span className="dot" aria-hidden="true" />
          <span aria-hidden="true">
            {m.letter} {formatAmount(m.grams)}
          </span>
        </span>
      ))}
    </span>
  )
}
