import { formatAmount, leftOrOver, progress } from './nutrients'
import type { Nutrition, Targets } from './api'
import { useCountUp } from './useCountUp'
import { WeightChip } from './WeightChip'

type Macro = 'protein' | 'carbs' | 'fat'

const macros: { macro: Macro; label: string; eaten: keyof Nutrition; target: keyof Targets }[] = [
  { macro: 'protein', label: 'Protein', eaten: 'protein_g', target: 'protein_g' },
  { macro: 'carbs', label: 'Carbs', eaten: 'carbs_g', target: 'carbs_g' },
  { macro: 'fat', label: 'Fat', eaten: 'fat_g', target: 'fat_g' },
]

type Props = { totals: Nutrition; targets: Targets }

// The day in one panel: the kcal left as the hero figure with its bar, three
// macro columns, and the weight row. Past the target the bar stays full and the
// words say "over": never red.
export function DaySummary({ totals, targets }: Props) {
  const over = totals.kcal > targets.kcal
  const figure = useCountUp(Math.round(Math.abs(targets.kcal - totals.kcal)))
  return (
    <section aria-label="Day summary" className="panel day-summary">
      <div role="group" aria-label="Calories" className="day-calories">
        <p className="day-hero">
          <span className="day-hero-figure">{figure}</span> kcal {over ? 'over' : 'left'}
        </p>
        <p className="day-eaten-of">
          {formatAmount(totals.kcal)} eaten of {formatAmount(targets.kcal)}
        </p>
        <Bar share={progress(totals.kcal, targets.kcal).share} hero />
      </div>
      <div className="macros">
        {macros.map((m) => (
          <div key={m.macro} role="group" aria-label={m.label} className="macro" data-macro={m.macro}>
            <p className="macro-name">
              <span className="dot" aria-hidden="true" />
              {m.label}
            </p>
            <p className="macro-figure">
              {formatAmount(totals[m.eaten])} / {formatAmount(targets[m.target])} g
            </p>
            <Bar share={progress(totals[m.eaten], targets[m.target]).share} />
            <p className="macro-left">{leftOrOver(totals[m.eaten], targets[m.target], 'g')}</p>
          </div>
        ))}
      </div>
      <div className="day-weight">
        <span>Weight today</span>
        <WeightChip />
      </div>
    </section>
  )
}

/** A thin bar; `share` is 0 to 1 and stays at 1 past the target. */
export function Bar({ share, hero }: { share: number; hero?: boolean }) {
  return (
    <div className={hero ? 'bar bar-hero' : 'bar'} aria-hidden="true">
      <span style={{ width: `${Math.round(share * 1000) / 10}%` }} />
    </div>
  )
}
