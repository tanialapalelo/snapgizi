import { Utensils } from 'lucide-react'
import type { Nutrition, Targets } from './api'
import { progress } from './nutrients'
import { useCountUp } from './useCountUp'

const macros = [
  { macro: 'carbs', label: 'Carbs', field: 'carbs_g' },
  { macro: 'protein', label: 'Protein', field: 'protein_g' },
  { macro: 'fat', label: 'Fat', field: 'fat_g' },
] as const

// One third of the 192 px ring, clockwise from the top, with room for the round ends.
function third(i: number): string {
  const at = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180
    return `${(96 + 90.5 * Math.cos(a)).toFixed(2)} ${(96 + 90.5 * Math.sin(a)).toFixed(2)}`
  }
  return `M${at(i * 120 + 5)}A90.5 90.5 0 0 1 ${at(i * 120 + 115)}`
}

type Props = { totals: Nutrition; targets: Targets }

// The day: a ring of three thirds, one per nutrient, round the kcal, and the
// same nutrients as meters beside it. Past a target its part stays full and the
// middle says "over": never red.
export function DaySummary({ totals, targets }: Props) {
  const over = totals.kcal > targets.kcal
  const figure = useCountUp(Math.round(Math.abs(targets.kcal - totals.kcal)))
  const parts = macros.map((m) => ({ ...m, eaten: totals[m.field], target: targets[m.field], share: progress(totals[m.field], targets[m.field]).share }))
  return (
    <section aria-label="Day summary" className="day-summary">
      <div role="group" aria-label="Calories" className="ring">
        <svg viewBox="0 0 192 192" aria-hidden="true">
          {parts.map((m, i) => (
            <g key={m.macro} data-macro={m.macro}>
              <path d={third(i)} />
              {m.share > 0 && <path className="ring-fill" d={third(i)} pathLength="100" strokeDasharray={`${m.share * 100} 200`} />}
            </g>
          ))}
        </svg>
        <p className="ring-left">
          {figure} {over ? 'over' : 'left'}
        </p>
        <p className="ring-kcal">
          <Utensils size={20} strokeWidth={1.5} aria-hidden="true" />
          {Math.round(totals.kcal)}
        </p>
        <p className="ring-of">of {targets.kcal} kcal</p>
      </div>
      <div className="meters">
        {parts.map((m) => (
          <div key={m.macro} role="group" aria-label={m.label} className="meter-row" data-macro={m.macro}>
            <span className="meter" aria-hidden="true">
              <span style={{ clipPath: `inset(${100 - m.share * 100}% 0 0 0)` }} />
            </span>
            <p>
              <b>{Math.round(m.eaten)}</b>/{Math.round(m.target)}g
              <span className="meter-name">{m.label}</span>
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}

/** A thin bar; `share` is 0 to 1 and stays at 1 past the target. */
export function Bar({ share }: { share: number }) {
  return (
    <div className="bar" aria-hidden="true">
      <span style={{ width: `${Math.round(share * 1000) / 10}%` }} />
    </div>
  )
}
