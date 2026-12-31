import { Check, House, Package, Store } from 'lucide-react'
import type { Origin } from './api'
import { origins, originLabel } from './meals'

type Props = { value: Origin[]; onChange: (o: Origin[]) => void; /** no "Where from?" legend: the caller has its own */ bare?: boolean }

// Home-cooked, Restaurant and Packaged: each chip toggles on its own, so a
// mixed plate can have several. None is fine. Optional everywhere it appears.
/** Adds or removes one origin; the list keeps the order of the chips. */
function toggle(value: Origin[], origin: Origin): Origin[] {
  const next = value.includes(origin) ? value.filter((v) => v !== origin) : [...value, origin]
  return origins.map((o) => o.origin).filter((o) => next.includes(o))
}

const icons = { home_cooked: House, restaurant: Store, packaged: Package }

/** The same choice as big tiles, on Scan. */
export function OriginTiles({ value, onChange }: Props) {
  return (
    <div className="n-options">
      {origins.map((o) => {
        const Icon = icons[o.origin]
        return (
          <button key={o.origin} type="button" aria-pressed={value.includes(o.origin)} onClick={() => onChange(toggle(value, o.origin))}>
            <Icon size={22} strokeWidth={1.5} aria-hidden="true" />
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function OriginChips({ value, onChange, bare }: Props) {
  const chips = (
    <div className="chips">
      {origins.map((o) => (
        <button key={o.origin} type="button" className="chip" aria-pressed={value.includes(o.origin)} onClick={() => onChange(toggle(value, o.origin))}>
          {value.includes(o.origin) && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}
          {o.label}
        </button>
      ))}
    </div>
  )
  if (bare) return chips
  return (
    <fieldset className="question">
      <legend>Where from? (optional)</legend>
      {chips}
    </fieldset>
  )
}

/** One small read-only chip per origin, for Check meal and a meal's details. */
export function OriginTags({ origins: list }: { origins: Origin[] }) {
  return list.map((o) => (
    <span key={o} className="chip-origin">
      {originLabel(o)}
    </span>
  ))
}
