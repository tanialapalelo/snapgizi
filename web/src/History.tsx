import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getDay, getHistory, type DayTotals, type Targets, type Today } from './api'
import { DaySummary } from './DaySummary'
import { dayNumber, formatDate, localDate, weekdayName } from './day'
import { EditMeal } from './EditMeal'
import { HistoryChart } from './HistoryChart'
import { filters, rangeFor, summarize, type HistoryFilter } from './historyView'
import { MealCards } from './MealCards'
import { formatAmount, progress } from './nutrients'
import { BackHead } from './PageHead'
import { DayCircle } from './WeekStrip'
import { Workouts } from './Workouts'

type Props = {
  timezone: string
  targets: Targets
  /** a day (YYYY-MM-DD) to open straight away, from Today's week strip */
  openDate?: string
  onBack: () => void
  /** called with true while a meal is being edited (the nav hides then) */
  onEditing?: (editing: boolean) => void
}

// History: the period, three figures and a chart for it, then a row per day.
// A day opens to a page like Today, where meals can be edited or deleted.
export function History({ timezone, targets, openDate, onBack, onEditing }: Props) {
  const [days, setDays] = useState<DayTotals[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<string | null>(openDate ?? null)
  const [filter, setFilter] = useState<HistoryFilter>('this-week')

  useEffect(() => {
    if (open !== null) return
    const ctrl = new AbortController()
    getHistory(ctrl.signal)
      .then(setDays)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setFailed(true)
      })
    return () => ctrl.abort()
  }, [open])

  if (open !== null) {
    // back to where the day was opened from: Today's week, or this list
    const fromToday = open === openDate
    return (
      <DayView
        date={open}
        timezone={timezone}
        targets={targets}
        back={fromToday ? 'Today' : 'History'}
        onBack={() => (fromToday ? onBack() : setOpen(null))}
        onEditing={onEditing}
      />
    )
  }

  const range = rangeFor(filter, new Date(), timezone)
  const summary = summarize(days ?? [], range, targets.kcal)
  const period = filters.find((f) => f.filter === filter)?.label.toLowerCase() ?? ''
  const logged = summary.days.filter((d) => d.meals > 0).length
  return (
    <main className="shell day-page history">
      <div className="day-side">
        <header className="place-head">
          <h1>History</h1>
          <div role="group" aria-label="Period" className="segments">
            {filters.map((f) => (
              <button key={f.filter} type="button" aria-pressed={filter === f.filter} onClick={() => setFilter(f.filter)}>
                {f.label}
              </button>
            ))}
          </div>
        </header>
        {failed && (
          <p role="alert" className="alert">
            History could not be loaded. Reload to try again.
          </p>
        )}
        {days && summary.average !== null && (
          <dl className="tiles" aria-label={`Average ${period}`}>
            <div>
              <dt>kcal a day</dt>
              <dd>{summary.average}</dd>
            </div>
            <div>
              <dt>of target</dt>
              <dd>{summary.percent ?? 0}%</dd>
            </div>
            <div>
              <dt>{logged === 1 ? 'day logged' : 'days logged'}</dt>
              <dd>{logged}</dd>
            </div>
          </dl>
        )}
        {days && <HistoryChart days={summary.days} range={range} target={targets.kcal} today={localDate(new Date(), timezone)} />}
      </div>
      <section className="day-main" aria-label="Days">
        {days && summary.average === null && <p className="history-empty">No meals {period}</p>}
        <ul className="day-list">
          {summary.days.map((d) => {
            const over = d.totals.kcal > targets.kcal
            // a workouts-only day is listed, but has no arc and is not in the average
            return (
              <li key={d.date}>
                <button type="button" className="day-row" aria-label={formatDate(d.date)} onClick={() => setOpen(d.date)}>
                  <span data-state={d.meals > 0 ? 'logged' : 'empty'}>
                    <DayCircle day={dayNumber(d.date)} share={d.meals > 0 ? progress(d.totals.kcal, targets.kcal).share : null} />
                  </span>
                  <span className="day-name">
                    {weekdayName(d.date)}
                    <small>{d.meals === 0 ? 'no meals logged' : d.meals === 1 ? '1 meal' : `${d.meals} meals`}</small>
                  </span>
                  {d.meals > 0 && (
                    <span className="day-kcal">
                      {d.totals.kcal} kcal
                      <small>of {formatAmount(targets.kcal)}{over ? ', over' : ''}</small>
                    </span>
                  )}
                  <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </main>
  )
}

type DayProps = { date: string; timezone: string; targets: Targets; back: string; onBack: () => void; onEditing?: (editing: boolean) => void }

// A past day looks like Today: the ring, then a card per meal. Deleting is in the edit form.
function DayView({ date, timezone, targets, back, onBack, onEditing }: DayProps) {
  const [day, setDay] = useState<Today | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [workoutBusy, setWorkoutBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)

  useEffect(() => {
    onEditing?.(editing !== null || workoutBusy)
    return () => onEditing?.(false)
  }, [editing, workoutBusy, onEditing])

  useEffect(() => {
    const ctrl = new AbortController()
    getDay(date, ctrl.signal)
      .then(setDay)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setFailed(true)
      })
    return () => ctrl.abort()
  }, [date, version])

  const meal = day?.meals.find((m) => m.id === editing)
  return (
    <main className="shell day-page">
      <div className="day-side">
        <BackHead title={formatDate(date)} back={back} onBack={onBack} />
        {failed && (
          <p role="alert" className="alert">
            Something went wrong. Reload to try again.
          </p>
        )}
        {day && <DaySummary totals={day.totals} targets={targets} />}
      </div>
      <div className="day-main">
        {meal ? (
          <EditMeal
            key={meal.id}
            meal={meal}
            onSaved={() => {
              setEditing(null)
              reload()
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          !failed && <MealCards meals={day?.meals ?? []} timezone={timezone} loading={day === null} onEdit={setEditing} />
        )}
      </div>
      {day && (
        <div className="day-rest">
          <Workouts workouts={day.workouts ?? []} totalKcal={day.workouts_kcal ?? 0} canAdd={false} onChanged={reload} onBusy={setWorkoutBusy} />
        </div>
      )}
    </main>
  )
}
