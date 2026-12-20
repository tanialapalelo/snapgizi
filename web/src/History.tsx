import { useEffect, useState } from 'react'
import { AddMeal } from './AddMeal'
import { EditItems } from './EditItems'
import { deleteMeal, getDay, getHistory, type DayTotals, type Meal, type Targets, type Today } from './api'
import { weekOf } from './day'
import { MealMacros, MealThumb } from './MealFacts'
import { groupBySlot } from './meals'

type Props = {
  timezone: string
  targets: Targets
  onBack: () => void
  /** called with true while a meal is being edited (the nav hides then) */
  onEditing?: (editing: boolean) => void
}

// History: this week as a strip, then every past day with its totals. A day
// opens to its meals, which can be edited or deleted.
export function History({ timezone, targets, onBack, onEditing }: Props) {
  const [days, setDays] = useState<DayTotals[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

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

  if (open !== null) return <DayView date={open} onBack={() => setOpen(null)} onEditing={onEditing} />

  const withData = new Set((days ?? []).map((d) => d.date))
  return (
    <main className="shell shell-wide">
      <header className="page-head">
        <button type="button" className="button-text" onClick={onBack}>
          ← Today
        </button>
        <h1>History</h1>
      </header>
      <nav aria-label="This week" className="week-strip">
        {weekOf(new Date(), timezone).map((d) => (
          <button key={d.date} type="button" className={withData.has(d.date) ? 'week-day has-data' : 'week-day'} onClick={() => setOpen(d.date)} aria-label={d.label}>
            <span>{d.weekday}</span>
            <span>{d.day}</span>
          </button>
        ))}
      </nav>
      {failed && (
        <p role="alert" className="alert">
          History could not be loaded. Reload to try again.
        </p>
      )}
      {days && days.length === 0 && <p className="empty">No days yet</p>}
      <ul className="day-list">
        {(days ?? []).map((d) => (
          <li key={d.date} className="card">
            <button type="button" className="button-text" onClick={() => setOpen(d.date)}>
              {d.date}
            </button>
            <span>
              {d.totals.kcal} of {targets.kcal} kcal
            </span>
          </li>
        ))}
      </ul>
    </main>
  )
}

function DayView({ date, onBack, onEditing }: { date: string; onBack: () => void; onEditing?: (editing: boolean) => void }) {
  const [day, setDay] = useState<Today | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)

  useEffect(() => {
    onEditing?.(editing !== null)
    return () => onEditing?.(false)
  }, [editing, onEditing])
  const [confirming, setConfirming] = useState<string | null>(null)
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
    try {
      await deleteMeal(id)
      setConfirming(null)
      setVersion((v) => v + 1)
    } catch {
      setFailed(true)
    }
  }

  return (
    <main className="shell shell-wide">
      <header className="page-head">
        <button type="button" className="button-text" onClick={onBack}>
          ← History
        </button>
        <h1>{date}</h1>
        {day && <p className="eyebrow">{day.totals.kcal} kcal · {day.totals.protein_g} g protein</p>}
      </header>
      {failed && (
        <p role="alert" className="alert">
          Something went wrong. Reload to try again.
        </p>
      )}
      {day && day.meals.length === 0 && <p className="empty">Nothing logged this day</p>}
      {groupBySlot(day?.meals ?? []).map((g) => (
        <section key={g.slot} aria-label={g.label} className="slot">
          <h3>{g.label}</h3>
          <ul>
            {g.meals.map((m) => (
              <MealRow
                key={m.id}
                meal={m}
                editing={editing === m.id}
                confirming={confirming === m.id}
                onEdit={() => setEditing(m.id)}
                onEdited={() => {
                  setEditing(null)
                  setVersion((v) => v + 1)
                }}
                onCancelEdit={() => setEditing(null)}
                onAskDelete={() => setConfirming(m.id)}
                onCancelDelete={() => setConfirming(null)}
                onDelete={() => void remove(m.id)}
              />
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

type RowProps = {
  meal: Meal
  editing: boolean
  confirming: boolean
  onEdit: () => void
  onEdited: () => void
  onCancelEdit: () => void
  onAskDelete: () => void
  onCancelDelete: () => void
  onDelete: () => void
}

function MealRow(p: RowProps) {
  const m = p.meal
  if (p.editing) {
    return (
      <li>
        {m.items.length > 1 ? (
          <EditItems meal={m} onSaved={p.onEdited} onCancel={p.onCancelEdit} />
        ) : (
          <AddMeal meal={m} onSaved={p.onEdited} onCancel={p.onCancelEdit} />
        )}
      </li>
    )
  }
  return (
    <li className="meal-row">
      <MealThumb meal={m} />
      <span className="meal-main">
        <span>{m.name}</span>
        <MealMacros meal={m} />
      </span>
      <span className="meal-kcal">{m.kcal} kcal</span>
      {p.confirming ? (
        <span role="alertdialog" aria-label={`Delete ${m.name}?`} className="row-actions">
          <span>Delete {m.name}?</span>
          <button type="button" className="button-text" onClick={p.onDelete}>
            Yes, delete
          </button>
          <button type="button" className="button-text" onClick={p.onCancelDelete}>
            Keep it
          </button>
        </span>
      ) : (
        <span className="row-actions">
          <button type="button" className="button-text" onClick={p.onEdit}>
            Edit
          </button>
          <button type="button" className="button-text" onClick={p.onAskDelete}>
            Delete
          </button>
        </span>
      )}
    </li>
  )
}
