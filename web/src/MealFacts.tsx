import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Cookie, Pencil, X } from 'lucide-react'
import { thumbnailUrl, type Meal } from './api'
import { formatTime } from './day'
import { originLabel, slots } from './meals'
import { formatAmount } from './nutrients'

// The picture of a meal row: the scan's thumbnail, or a round chip with a
// cookie for meals typed in by hand.
export function MealThumb({ meal }: { meal: Meal }) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)

  // The dialog's only control is Close, so Tab stays on it; closing hands
  // focus back to the thumbnail that opened it.
  function close() {
    setOpen(false)
    opener.current?.focus()
  }
  // While the photo is open the page behind stays put: fixed at its scroll
  // position, and put back exactly there on close.
  useEffect(() => {
    if (!open) return
    const y = window.scrollY
    const body = document.body
    const before = { position: body.style.position, top: body.style.top, width: body.style.width }
    body.style.position = 'fixed'
    body.style.top = `-${y}px`
    body.style.width = '100%'
    return () => {
      body.style.position = before.position
      body.style.top = before.top
      body.style.width = before.width
      window.scrollTo(0, y)
    }
  }, [open])
  if (!meal.has_thumbnail) {
    return (
      <span className="meal-thumb">
        <Cookie size={24} strokeWidth={2} aria-hidden="true" />
      </span>
    )
  }
  return (
    <>
      <button ref={opener} type="button" className="meal-thumb" aria-label={`Show photo of ${meal.name}`} onClick={() => setOpen(true)}>
        <img src={thumbnailUrl(meal.id)} alt="" width={56} height={56} loading="lazy" />
      </button>
      {open &&
        // Rendered on <body>: an ancestor with a transform would otherwise
        // become the containing block of this fixed dialog, centring the
        // photo in the whole page instead of the viewport.
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={meal.name}
            className="thumb-dialog"
            onClick={(e) => {
              if (e.target === e.currentTarget) close()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') close()
              if (e.key === 'Tab') e.preventDefault()
            }}
          >
            <img src={thumbnailUrl(meal.id)} alt={meal.name} />
            <button type="button" className="thumb-close" autoFocus onClick={close}>
              <X size={18} strokeWidth={2} aria-hidden="true" />
              Close
            </button>
          </div>,
          document.body,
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

// The inside of a meal row: thumbnail, "Slot · time" over the name and P/C/F,
// and the kcal on the right. With `onEdit`, everything but the thumbnail is one
// button (at least --tap high) with a pencil at its right.
export function MealRowBody({ meal, timezone, onEdit }: { meal: Meal; timezone: string; onEdit?: () => void }) {
  const slot = slots.find((s) => s.slot === meal.slot)?.label ?? meal.slot
  const text = (
    <>
      <span className="meal-main">
        <span className="meal-when">
          {slot} · {formatTime(meal.eaten_at, timezone)}
          {meal.origin && <span className="chip-origin">{originLabel(meal.origin)}</span>}
        </span>
        <span className="meal-name">{meal.name}</span>
        <MealMacros meal={meal} />
      </span>
      <span className="meal-kcal">{meal.kcal} kcal</span>
    </>
  )
  return (
    <>
      <MealThumb meal={meal} />
      {onEdit ? (
        <button type="button" className="meal-tap" aria-label={`Edit ${meal.name}`} onClick={onEdit}>
          {text}
          <Pencil size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        text
      )}
    </>
  )
}
