import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getDay, getHistory, type DayTotals, type Targets, type Today } from './api'
import { dayNumber, formatDate, localDate, weekdayName } from './day'
import { filters, rangeFor, summarize, type HistoryFilter } from './historyView'
import { MealRow } from './MealRow'
import { formatAmount, progress } from './nutrients'
import { BackHead, DayCircle, NightMeals, NightSummary } from './Night'
import { NightChart } from './NightChart'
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

// History: filter chips, the average a day, then one row per day with meals.
// A day opens to its slot sections, where meals can be edited or deleted.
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

  if (open !== null) return <DayView date={open} timezone={timezone} targets={targets}
    // back to where the day was opened from: Today's week, or this list
    back={open === openDate ? 'Today' : 'History'} onBack={() => (open === openDate ? onBack() : setOpen(null))} onEditing={onEditing} />

  const range = rangeFor(filter, new Date(), timezone)
  const summary = summarize(days ?? [], range, targets.kcal)
  const period = filters.find((f) => f.filter === filter)?.label.toLowerCase() ?? ''
  const logged = summary.days.filter((d) => d.meals > 0).length
  return (
    <main className="shell night n-history">
      <div className="n-side">
        <header className="n-title">
          <h1>History</h1>
          <div role="group" aria-label="Period" className="n-segments">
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
          <dl className="n-tiles">
            <div><dd>{summary.average}</dd><dt>kcal a day</dt></div>
            <div><dd>{summary.percent}%</dd><dt>of target</dt></div>
            <div><dd>{logged}</dd><dt>{logged === 1 ? 'day logged' : 'days logged'}</dt></div>
          </dl>
        )}
        {days && <NightChart days={summary.days} range={range} target={targets.kcal} today={localDate(new Date(), timezone)} />}
      </div>
      <section className="n-main" aria-label="Days">
        {days && summary.average === null && <p className="n-loading">No meals {period}</p>}
        <ul className="n-days">
          {summary.days.map((d) => {
            const over = d.totals.kcal > targets.kcal
            // a workouts-only day is listed, but has no arc and is not in the average
            return (
              <li key={d.date}>
                <button type="button" className="n-day-row" aria-label={formatDate(d.date)} onClick={() => setOpen(d.date)}>
                  <span className="n-day" data-state={d.meals > 0 ? 'logged' : 'none'}>
                    <DayCircle day={dayNumber(d.date)} share={d.meals > 0 ? progress(d.totals.kcal, targets.kcal).share : null} />
                  </span>
                  <span className="n-day-name">
                    {weekdayName(d.date)}
                    <small>{d.meals === 0 ? 'no meals logged' : d.meals === 1 ? '1 meal' : `${d.meals} meals`}</small>
                  </span>
                  {d.meals > 0 && (
                    <span className="n-day-kcal">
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

  useEffect(() => {
    onEditing?.(editing !== null || workoutBusy)
    return () => onEditing?.(false)
  }, [editing, workoutBusy, onEditing])
  const [version, setVersion] = useState(0)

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

  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (editing !== null) form.current?.scrollIntoView?.()
  }, [editing])
  const meal = day?.meals.find((m) => m.id === editing)
  return (
    <main className="shell night">
      <div className="n-side">
        <BackHead title={formatDate(date)} back={back} onBack={onBack} />
        {failed && (
          <p role="alert" className="alert">
            Something went wrong. Reload to try again.
          </p>
        )}
        {day && <NightSummary totals={day.totals} targets={targets} />}
      </div>
      <div className="n-main">
        {meal ? (
          <div className="n-edit" ref={form}>
            <h2>Edit meal</h2>
            <ul>
            <MealRow meal={meal} timezone={timezone} editing onEdit={() => undefined}
              onEdited={() => { setEditing(null); setVersion((v) => v + 1) }} onCancelEdit={() => setEditing(null)} />
            </ul>
          </div>
        ) : (
          !failed && <NightMeals meals={day?.meals ?? []} timezone={timezone} loading={day === null} onEdit={setEditing} />
        )}
      </div>
      {day && (
        <div className="n-work">
          <Workouts workouts={day.workouts ?? []} totalKcal={day.workouts_kcal ?? 0} canAdd={false} onChanged={() => setVersion((v) => v + 1)} onBusy={setWorkoutBusy} />
        </div>
      )}
    </main>
  )
}
