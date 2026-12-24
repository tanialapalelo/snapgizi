import type { weekOf } from './day'

type Props = {
  week: ReturnType<typeof weekOf>
  /** local dates that have something logged */
  logged: string[]
  /** the local date of today */
  today: string
  onOpen: (date: string) => void
}

// Seven days, Monday to Sunday: the weekday letter over the date. A day with
// something logged has a small dot; today is filled. A tap opens that day.
export function WeekStrip({ week, logged, today, onOpen }: Props) {
  return (
    <div role="group" aria-label="This week" className="week-strip">
      {week.map((d) => {
        const isToday = d.date === today
        return (
          <button
            key={d.date}
            type="button"
            className={isToday ? 'week-day week-day-today' : 'week-day'}
            aria-label={isToday ? `${d.label}, today` : d.label}
            aria-current={isToday ? 'date' : undefined}
            onClick={() => onOpen(d.date)}
          >
            <span className="week-weekday" aria-hidden="true">
              {d.weekday}
            </span>
            <span className="week-date" aria-hidden="true">
              {d.day}
            </span>
            {logged.includes(d.date) && <span className="week-dot" aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}
