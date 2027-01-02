import type { DayWeight } from './api'
import { dayNumber, formatDate, weekdayName } from './day'
import { datesOf, type DateRange } from './historyView'

const DOTS_MAX = 10 // more than this and the dots run into each other on a phone

/** Whole kg around the weights, at least 2 kg apart, so a small change stays small. */
function scaleOf(kgs: number[]): { low: number; high: number } {
  let low = Math.floor(Math.min(...kgs))
  let high = Math.ceil(Math.max(...kgs))
  while (high - low < 2 || (high - low) % 2 !== 0) {
    if (high - Math.max(...kgs) <= Math.min(...kgs) - low) high++
    else low--
  }
  return { low, high }
}

// The weights logged in the period, as one line. It only shows them: no target
// and no judgement. The scale does not start at 0, which a line allows.
export function WeightChart({ weights, range, today }: { weights: DayWeight[]; range: DateRange; today: string }) {
  const first = weights[0]
  const last = weights[weights.length - 1]
  if (!first || !last) return null
  const dates = datesOf(range)
  const { low, high } = scaleOf(weights.map((w) => w.weight_kg))
  const up = (kg: number) => Math.round(((kg - low) / (high - low)) * 1000) / 10
  const across = (date: string) => Math.round(((dates.indexOf(date) + 0.5) / dates.length) * 1000) / 10
  const week = dates.length === 7
  const label = (date: string) => (week ? weekdayName(date).slice(0, 3) : Number(date.slice(8)) % 7 === 1 ? dayNumber(date) : '')
  const said = first === last ? '' : `, from ${first.weight_kg} kg on ${formatDate(first.date)}`
  return (
    <figure className="chart" role="img" aria-label={`Weight: ${last.weight_kg} kg on ${formatDate(last.date)}${said}`}>
      <figcaption>
        Weight <span>last {last.weight_kg} kg</span>
      </figcaption>
      <div className="chart-plot" data-kind="weight">
        {[low, (low + high) / 2, high].map((kg) => (
          <span key={kg} className="chart-line" style={{ bottom: `${up(kg)}%` }}>
            <span>{kg}</span>
          </span>
        ))}
        <svg className="weight-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={weights.map((w) => `${across(w.date)},${100 - up(w.weight_kg)}`).join(' ')} vectorEffect="non-scaling-stroke" />
        </svg>
        {dates.map((date, i) => {
          const w = weights.find((x) => x.date === date)
          return (
            <span key={date} className="chart-day" data-today={date === today || undefined}>
              {w && (
                <>
                  <span className="weight-dot" data-quiet={(weights.length > DOTS_MAX && w !== last) || undefined} style={{ bottom: `${up(w.weight_kg)}%` }} />
                  <span className="chart-tip" data-side={i < dates.length / 2 ? 'left' : 'right'}>
                    {weekdayName(date).slice(0, 3)} {dayNumber(date)}: {w.weight_kg} kg
                  </span>
                </>
              )}
              <span className="chart-label">{label(date)}</span>
            </span>
          )
        })}
      </div>
    </figure>
  )
}
