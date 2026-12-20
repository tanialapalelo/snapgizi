import { useState } from 'react'
import { X } from 'lucide-react'
import { thumbnailUrl, type Meal } from './api'
import { formatAmount } from './nutrients'
import { PlateArt } from './PlateArt'

// The picture of a meal row: the scan's thumbnail, or the drawn plate for
// meals typed in by hand.
export function MealThumb({ meal }: { meal: Meal }) {
  const [open, setOpen] = useState(false)
  if (!meal.has_thumbnail) {
    return (
      <span className="meal-thumb">
        <PlateArt />
      </span>
    )
  }
  return (
    <>
      <button type="button" className="meal-thumb" aria-label={`Show photo of ${meal.name}`} onClick={() => setOpen(true)}>
        <img src={thumbnailUrl(meal.id)} alt="" width={48} height={48} loading="lazy" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={meal.name}
          className="thumb-dialog"
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        >
          <img src={thumbnailUrl(meal.id)} alt={meal.name} />
          <button type="button" className="thumb-close" autoFocus onClick={() => setOpen(false)}>
            <X size={18} strokeWidth={2} aria-hidden="true" />
            Close
          </button>
        </div>
      )}
    </>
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
