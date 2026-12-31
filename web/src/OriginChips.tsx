import { Check, House, Package, Store } from 'lucide-react'
import type { Origin } from './api'
import { origins, originLabel } from './meals'

type Props = { value: Origin[]; onChange: (o: Origin[]) => void }

// Home-cooked, Restaurant and Packaged: each chip toggles on its own, so a
// mixed plate can have several. None is fine. Optional everywhere it appears.
/** Adds or removes one origin; the list keeps the order of the chips. */
function toggle(value: Origin[], origin: Origin): Origin[] {
  const next = value.includes(origin) ? value.filter((v) => v !== origin) : [...value, origin]
  return origins.map((o) => o.origin).filter((o) => next.includes(o))
}

const icons = { home_cooked: House, restaurant: Store, packaged: Package }

/** The same choice as three tiles, on Scan. */
export function OriginTiles({ value, onChange }: Props) {
  return (
    <div className="origin-tiles">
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

export function OriginChips({ value, onChange }: Props) {
  return (
    <fieldset className="question">
      <legend>Where from? (optional)</legend>
      <div className="chips">
        {origins.map((o) => (
          <button key={o.origin} type="button" className="chip" aria-pressed={value.includes(o.origin)} onClick={() => onChange(toggle(value, o.origin))}>
            {value.includes(o.origin) && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** One small read-only chip per origin, on Check meal. */
export function OriginTags({ origins: list }: { origins: Origin[] }) {
  return list.map((o) => (
    <span key={o} className="chip-origin">
      {originLabel(o)}
    </span>
  ))
}
