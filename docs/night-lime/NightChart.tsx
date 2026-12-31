import type { DayTotals } from './api'
import { dayNumber, weekdayName } from './day'
import type { DateRange } from './historyView'

type Props = { days: DayTotals[]; range: DateRange; target: number; today: string }

const DAY_MS = 86_400_000

function datesOf({ from, to }: DateRange): string[] {
  const dates = []
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAY_MS) dates.push(new Date(t).toISOString().slice(0, 10))
  return dates
}

/** Kcal a day against the target. The rows beside it hold the same numbers, so it is one image to a screen reader. */
export function NightChart({ days, range, target, today }: Props) {
  const dates = datesOf(range)
  const kcalOf = (date: string) => days.find((d) => d.date === date && d.meals > 0)?.totals.kcal
  // a day over the target rises past its line
  const top = Math.max(target, ...dates.map((d) => kcalOf(d) ?? 0)) || 1
  const week = dates.length === 7
  return (
    <figure className="n-chart" role="img" aria-label={`Calories a day against a target of ${target} kcal`}>
      <figcaption>Calories vs target <span>target {target}</span></figcaption>
      <div className="n-plot" data-size={week ? 'week' : 'month'}>
        {[0, target / 2, target].map((v) => (
          <span key={v} className="n-line" data-target={v === target || undefined} style={{ bottom: `${(v / top) * 100}%` }}><i>{Math.round(v)}</i></span>
        ))}
        {dates.map((d) => {
          const kcal = kcalOf(d)
          return (
            <span key={d} className="n-col" data-today={d === today || undefined}>
              {kcal !== undefined && <span className="n-bar" style={{ height: `${(kcal / top) * 100}%` }} />}
              {kcal !== undefined && <span className="n-tip">{weekdayName(d).slice(0, 3)} {dayNumber(d)}: {kcal} kcal</span>}
              <i>{week ? weekdayName(d).slice(0, 3) : Number(d.slice(8)) % 7 === 1 ? dayNumber(d) : ''}</i>
            </span>
          )
        })}
      </div>
    </figure>
  )
}
