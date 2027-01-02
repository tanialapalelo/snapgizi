import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AddMeal } from './AddMeal'
import { getDay, getHistory, getWeights, type DayTotals, type DayWeight, type Slot, type Targets, type Today } from './api'
import { DaySummary } from './DaySummary'
import { dayNumber, formatDate, localDate, weekdayName } from './day'
import { DayForm, EditMeal } from './EditMeal'
import { HistoryChart } from './HistoryChart'
import { filters, monthName, rangeFor, shiftMonth, summarize, type HistoryFilter } from './historyView'
import { MealCards } from './MealCards'
import { formatAmount, progress } from './nutrients'
import { BackHead } from './PageHead'
import { useBack } from './useBack'
import { DayCircle } from './WeekStrip'
import { WeightChart } from './WeightChart'
import { Workouts } from './Workouts'

type Props = {
  timezone: string
  targets: Targets
  /** a day (YYYY-MM-DD) to open straight away, from Today's week strip */
  openDate?: string
  onBack: () => void
  /** called with true while a meal is being added or edited (the nav hides then) */
  onEditing?: (editing: boolean) => void
  /** called with the day that is open, or null: Scan and Manual then add to that day */
  onOpenDay?: (date: string | null) => void
}

// History: the period, three figures and a chart for it, then a row per day.
// A day opens to a page like Today, where meals can be added, edited or deleted.
export function History({ timezone, targets, openDate, onBack, onEditing, onOpenDay }: Props) {
  const [days, setDays] = useState<DayTotals[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<string | null>(openDate ?? null)
  const [filter, setFilter] = useState<HistoryFilter>('this-week')
  const today = localDate(new Date(), timezone)
  const [month, setMonth] = useState(today.slice(0, 7))
  // the weeks are always among the latest days; a month is asked for by name
  const asked = filter === 'month' ? month : undefined
  const range = rangeFor(filter, new Date(), timezone, month)
  const { from, to } = range
  const [weights, setWeights] = useState<{ from: string; list: DayWeight[] } | null>(null)

  useEffect(() => {
    onOpenDay?.(open)
    return () => onOpenDay?.(null)
  }, [open, onOpenDay])

  useEffect(() => {
    if (open !== null) return
    const ctrl = new AbortController()
    getHistory(ctrl.signal, asked)
      .then((d) => {
        setDays(d)
        setFailed(false)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setFailed(true)
      })
    return () => ctrl.abort()
  }, [open, asked])

  useEffect(() => {
    if (open !== null) return
    const ctrl = new AbortController()
    getWeights(from, to, ctrl.signal)
      .then((list) => setWeights({ from, list }))
      .catch(() => undefined) // the days are what matters here; the line just stays out
    return () => ctrl.abort()
  }, [open, from, to])

  useBack(open !== null && open !== openDate, () => setOpen(null))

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
        onMoved={setOpen}
        onEditing={onEditing}
      />
    )
  }

  // The old month's days leave at once, so they never stand under the new name.
  function show(next: HistoryFilter, nextMonth: string) {
    if (next === filter && nextMonth === month) return
    if (next === 'month' || filter === 'month') setDays(null)
    setFilter(next)
    setMonth(nextMonth)
  }
  const step = (by: number) => show('month', shiftMonth(month, by))

  const summary = summarize(days ?? [], range, targets.kcal)
  const period = filter === 'month' ? `in ${monthName(month)}` : (filters.find((f) => f.filter === filter)?.label.toLowerCase() ?? '')
  const logged = summary.days.filter((d) => d.meals > 0).length
  return (
    <main className="shell day-page history">
      <div className="day-side">
        <header className="place-head">
          <h1>History</h1>
          <div role="group" aria-label="Period" className="segments">
            {filters.map((f) => (
              <button key={f.filter} type="button" aria-pressed={filter === f.filter} onClick={() => show(f.filter, today.slice(0, 7))}>
                {f.label}
              </button>
            ))}
          </div>
        </header>
        {filter === 'month' && (
          <div className="month-step">
            <button type="button" className="button-round" aria-label="Earlier month" onClick={() => step(-1)}>
              <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <p aria-live="polite">{monthName(month)}</p>
            <button type="button" className="button-round" aria-label="Later month" disabled={month >= today.slice(0, 7)} onClick={() => step(1)}>
              <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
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
        {days && <HistoryChart days={summary.days} range={range} target={targets.kcal} today={today} />}
        {days && weights?.from === from && <WeightChart weights={weights.list} range={range} today={today} />}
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

type DayProps = { date: string; timezone: string; targets: Targets; back: string; onBack: () => void; onEditing?: (editing: boolean) => void; /** a meal was moved to another day: open that one */ onMoved: (date: string) => void }

// A past day looks like Today: the ring, a card per meal and a row per empty slot,
// for a meal that was forgotten. Deleting is in the edit form.
function DayView({ date, timezone, targets, back, onBack, onEditing, onMoved }: DayProps) {
  const [day, setDay] = useState<Today | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState<{ slot?: Slot } | null>(null)
  const [workoutBusy, setWorkoutBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)

  useBack(editing !== null || adding !== null, () => {
    setEditing(null)
    setAdding(null)
  })

  useEffect(() => {
    onEditing?.(editing !== null || adding !== null || workoutBusy)
    return () => onEditing?.(false)
  }, [editing, adding, workoutBusy, onEditing])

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

  // This week's strip also opens days to come.
  const canAdd = date <= localDate(new Date(), timezone)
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
            day={date}
            today={localDate(new Date(), timezone)}
            onSaved={(moved) => {
              setEditing(null)
              if (moved) onMoved(moved)
              else reload()
            }}
            onCancel={() => setEditing(null)}
          />
        ) : adding ? (
          <DayForm title="Add meal">
            <AddMeal
              slot={adding.slot}
              date={date}
              onSaved={() => {
                setAdding(null)
                reload()
              }}
              onCancel={() => setAdding(null)}
            />
          </DayForm>
        ) : (
          !failed && <MealCards withOrigins meals={day?.meals ?? []} timezone={timezone} loading={day === null} onAdd={canAdd ? (slot) => setAdding({ slot }) : undefined} onEdit={setEditing} />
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
