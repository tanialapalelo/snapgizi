import { DayRing } from './DayRing'
import type { weekOf } from './day'

type Props = {
  week: ReturnType<typeof weekOf>
  /** kcal eaten by local date; days without meals are left out */
  eaten: Record<string, number>
  target: number
  /** the local date of today */
  today: string
  onOpen: (date: string) => void
}

// Seven days, Monday to Sunday, each a mini ring. Today sits on a white pill.
// A tap opens that day.
export function WeekStrip({ week, eaten, target, today, onOpen }: Props) {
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
            <DayRing eaten={eaten[d.date] ?? 0} target={target} label={d.day} size="small" today={isToday} />
          </button>
        )
      })}
    </div>
  )
}
