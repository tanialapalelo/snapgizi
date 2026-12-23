import { useEffect, useState } from 'react'
import { DayRing } from './DayRing'
import { ApiError, deleteMeal, getDay, getHistory, type DayTotals, type Targets, type Today } from './api'
import { dayNumber, formatDate, weekdayName } from './day'
import { filters, rangeFor, summarize, type HistoryFilter } from './historyView'
import { MealRow } from './MealRow'
import { formatAmount } from './nutrients'
import { SlotSections } from './SlotSections'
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

  if (open !== null) return <DayView date={open} timezone={timezone} onBack={() => setOpen(null)} onEditing={onEditing} />

  const summary = summarize(days ?? [], rangeFor(filter, new Date(), timezone), targets.kcal)
  const period = filters.find((f) => f.filter === filter)?.label.toLowerCase() ?? ''
  return (
    <main className="shell shell-wide">
      <header className="page-head">
        <button type="button" className="button-text" onClick={onBack}>
          ← Today
        </button>
        <h1>History</h1>
      </header>
      <div role="group" aria-label="Period" className="chips">
        {filters.map((f) => (
          <button key={f.filter} type="button" className="chip" aria-pressed={filter === f.filter} onClick={() => setFilter(f.filter)}>
            {f.label}
          </button>
        ))}
      </div>
      {failed && (
        <p role="alert" className="alert">
          History could not be loaded. Reload to try again.
        </p>
      )}
      {days && (
        <section aria-label="Average" className="card history-average">
          {summary.average === null ? (
            <p className="history-line">No meals {period}</p>
          ) : (
            <>
              <p className="history-figure">{summary.average} kcal a day</p>
              <p className="history-line">
                average {period}, {summary.percent}% of target
              </p>
            </>
          )}
        </section>
      )}
      <ul className="day-list">
        {summary.days.map((d) => {
          const over = d.totals.kcal > targets.kcal
          if (d.meals === 0) {
            // only workouts that day: listed, but no ring and not in the average
            return (
              <li key={d.date}>
                <button type="button" className="day-row" aria-label={formatDate(d.date)} onClick={() => setOpen(d.date)}>
                  <DayRing eaten={0} target={targets.kcal} label={dayNumber(d.date)} size="large" />
                  <span className="day-main">
                    <span className="day-weekday">{weekdayName(d.date)}</span>
                    <span className="day-meals">no meals logged</span>
                  </span>
                </button>
              </li>
            )
          }
          return (
            <li key={d.date}>
              <button type="button" className="day-row" aria-label={formatDate(d.date)} onClick={() => setOpen(d.date)}>
                <DayRing eaten={d.totals.kcal} target={targets.kcal} label={dayNumber(d.date)} size="large" />
                <span className="day-main">
                  <span className="day-weekday">{weekdayName(d.date)}</span>
                  <span className="day-meals">{d.meals === 1 ? '1 meal' : `${d.meals} meals`}</span>
                </span>
                <span className="day-kcal">
                  <span className="day-eaten">{d.totals.kcal} kcal</span>
                  <span className="day-of">
                    of {formatAmount(targets.kcal)} kcal{over ? ', over' : ''}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </main>
  )
}

function DayView({ date, timezone, onBack, onEditing }: { date: string; timezone: string; onBack: () => void; onEditing?: (editing: boolean) => void }) {
  const [day, setDay] = useState<Today | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  // while a delete is being confirmed the nav is hidden, so it cannot cover the buttons
  const [confirming, setConfirming] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [workoutBusy, setWorkoutBusy] = useState(false)

  useEffect(() => {
    onEditing?.(editing !== null || confirming !== null || workoutBusy)
    return () => onEditing?.(false)
  }, [editing, confirming, workoutBusy, onEditing])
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

  async function remove(id: string) {
    setDeleteError('')
    try {
      await deleteMeal(id)
      setConfirming(null)
      setVersion((v) => v + 1)
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'The server is not reachable')
    }
  }

  return (
    <main className="shell shell-wide">
      <header className="page-head">
        <button type="button" className="button-text" onClick={onBack}>
          ← History
        </button>
        <h1>{formatDate(date)}</h1>
        {day && (
          <p className="eyebrow">
            {day.meals.length === 0 ? 'no meals logged' : `${day.totals.kcal} kcal · ${day.totals.protein_g} g protein`}
          </p>
        )}
      </header>
      {failed && (
        <p role="alert" className="alert">
          Something went wrong. Reload to try again.
        </p>
      )}
      <SlotSections
        loading={day === null && !failed}
        meals={day?.meals ?? []}
        timezone={timezone}
        renderMeal={(m) => (
          <MealRow
            key={m.id}
            meal={m}
            timezone={timezone}
            editing={editing === m.id}
            confirming={confirming === m.id}
            onEdit={() => setEditing(m.id)}
            onEdited={() => {
              setEditing(null)
              setVersion((v) => v + 1)
            }}
            onCancelEdit={() => setEditing(null)}
            deleteError={confirming === m.id ? deleteError : ''}
            onAskDelete={() => { setDeleteError(''); setConfirming(m.id) }}
            onCancelDelete={() => setConfirming(null)}
            onDelete={() => void remove(m.id)}
          />
        )}
      />
      {day && (
        <Workouts workouts={day.workouts ?? []} totalKcal={day.workouts_kcal ?? 0} canAdd={false} onChanged={() => setVersion((v) => v + 1)} onBusy={setWorkoutBusy} />
      )}
    </main>
  )
}
