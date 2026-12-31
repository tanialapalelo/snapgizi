import type { DayTotals } from './api'
import { dayNumber, weekdayName } from './day'
import { datesOf, type DateRange } from './historyView'

type Props = {
  days: DayTotals[]
  range: DateRange
  target: number
  /** the local date of today */
  today: string
}

// Kcal a day against the target. A day over the target rises past its line, in
// the same colour. The rows beside it hold the same numbers, so the chart is one
// image to a screen reader.
export function HistoryChart({ days, range, target, today }: Props) {
  const dates = datesOf(range)
  const kcalOf = (date: string) => days.find((d) => d.date === date && d.meals > 0)?.totals.kcal
  const top = Math.max(target, ...dates.map((d) => kcalOf(d) ?? 0)) || 1
  const height = (kcal: number) => `${Math.round((kcal / top) * 1000) / 10}%`
  const week = dates.length === 7
  // a week names every day, a month every seventh
  const label = (date: string) => (week ? weekdayName(date).slice(0, 3) : Number(date.slice(8)) % 7 === 1 ? dayNumber(date) : '')
  return (
    <figure className="chart" role="img" aria-label={`Calories a day against a target of ${target} kcal`}>
      <figcaption>
        Calories vs target <span>target {target}</span>
      </figcaption>
      <div className="chart-plot" data-size={week ? 'week' : 'month'}>
        {[0, target / 2, target].map((kcal) => (
          <span key={kcal} className="chart-line" data-target={kcal === target || undefined} style={{ bottom: height(kcal) }}>
            <span>{Math.round(kcal)}</span>
          </span>
        ))}
        {dates.map((date, i) => {
          const kcal = kcalOf(date)
          return (
            <span key={date} className="chart-day" data-date={date} data-today={date === today || undefined}>
              {kcal !== undefined && (
                <>
                  <span className="chart-bar" style={{ height: height(kcal) }} />
                  <span className="chart-tip" data-side={i < dates.length / 2 ? 'left' : 'right'}>
                    {weekdayName(date).slice(0, 3)} {dayNumber(date)}: {kcal} kcal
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
