import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { thumbnailUrl, type Meal } from './api'
import { useBack } from './useBack'

// The photo on a meal card: the scan's thumbnail. A tap opens it large.
export function MealThumb({ meal }: { meal: Meal }) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)

  // The dialog's only control is Close, so Tab stays on it; closing hands
  // focus back to the thumbnail that opened it.
  function close() {
    setOpen(false)
    opener.current?.focus()
  }
  useBack(open, close)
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
