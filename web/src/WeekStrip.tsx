import type { DayTotals } from './api'
import type { weekOf } from './day'
import { progress } from './nutrients'

type CircleProps = { day: string; /** that day's kcal against the target, 0 to 1; null: nothing logged */ share: number | null }

/** A day's number in a circle; the arc round it is that day's kcal against the target. */
export function DayCircle({ day, share }: CircleProps) {
  return (
    <span className="day-circle">
      {share !== null && (
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="20" />
          {share > 0 && <circle cx="21" cy="21" r="20" pathLength="100" strokeDasharray={`${share * 100} 100`} />}
        </svg>
      )}
      <span className="day-number">{day}</span>
    </span>
  )
}

type Props = {
  week: ReturnType<typeof weekOf>
  /** the days with something logged */
  past: DayTotals[]
  /** the local date of today */
  today: string
  /** today's kcal so far: fresher than `past` */
  eaten: number
  target: number
  onOpen: (date: string) => void
}

// Seven days, Monday to Sunday. A day with something logged is filled green,
// today is lime. A tap opens that day.
export function WeekStrip({ week, past, today, eaten, target, onOpen }: Props) {
  return (
    <div role="group" aria-label="This week" className="week-strip">
      {week.map((d) => {
        const isToday = d.date === today
        const kcal = isToday ? eaten : past.find((p) => p.date === d.date)?.totals.kcal
        return (
          <button
            key={d.date}
            type="button"
            className="week-day"
            data-state={isToday ? 'today' : kcal === undefined ? 'empty' : 'logged'}
            aria-label={isToday ? `${d.label}, today` : d.label}
            aria-current={isToday ? 'date' : undefined}
            onClick={() => onOpen(d.date)}
          >
            <span className="week-weekday">{d.label.slice(0, 3)}</span>
            <DayCircle day={d.day} share={kcal === undefined ? null : progress(kcal, target).share} />
          </button>
        )
      })}
    </div>
  )
}
