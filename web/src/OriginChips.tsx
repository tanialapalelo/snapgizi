import { Check } from 'lucide-react'
import type { Origin } from './api'
import { origins } from './meals'

type Props = { value: Origin | null; onChange: (o: Origin | null) => void; /** no "Where from?" legend: the caller has its own */ bare?: boolean }

// Home-cooked, Restaurant or Packaged: at most one, and tapping the chosen one
// again clears it. Optional everywhere it appears.
export function OriginChips({ value, onChange, bare }: Props) {
  const chips = (
    <div className="chips">
      {origins.map((o) => (
        <button key={o.origin} type="button" className="chip" aria-pressed={value === o.origin} onClick={() => onChange(value === o.origin ? null : o.origin)}>
          {value === o.origin && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}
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
