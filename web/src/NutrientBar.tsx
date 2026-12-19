import type { CSSProperties } from 'react'
import { barGeometry, formatAmount, TICK_AT } from './nutrients'

export type Nutrient = 'kcal' | 'protein' | 'carbs' | 'fat'

type Props = {
  nutrient: Nutrient
  label: string
  eaten: number
  target: number
  unit: 'kcal' | 'g'
  /** The large version, for calories at the top of the plate. */
  lead?: boolean
}

// One nutrient against its target: the numbers, then the bar with its target
// tick. The numbers carry the meaning; the bar is decoration for sighted users.
export function NutrientBar({ nutrient, label, eaten, target, unit, lead = false }: Props) {
  const { fill, over, overAmount } = barGeometry(eaten, target)
  const tone = { '--bar-tone': `var(--color-${nutrient})` } as CSSProperties
  return (
    <div role="group" aria-label={label} className={lead ? 'nutrient nutrient-lead' : 'nutrient'} style={tone}>
      <span className="nutrient-label">{label}</span>
      <span className="nutrient-value">
        <span className="nutrient-eaten">{formatAmount(eaten)}</span> / {formatAmount(target)} {unit}
      </span>
      {overAmount > 0 && (
        <span className="nutrient-over">
          {formatAmount(overAmount)} {unit} over
        </span>
      )}
      <span className="bar" aria-hidden="true">
        <span className="bar-fill" style={{ width: `${fill}%` }} />
        {over > 0 && <span className="bar-fill bar-over" style={{ left: `${fill}%`, width: `${over}%` }} />}
        <span className="bar-tick" style={{ left: `${TICK_AT}%` }} />
      </span>
    </div>
  )
}
