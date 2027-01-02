import { useState, type FormEvent } from 'react'
import { ApiError, deleteMeal, updateMealItems, type Meal, type MealItem, type Origin, type Slot } from './api'
import { DeleteConfirm } from './DeleteConfirm'
import { SlotAndDay } from './SlotAndDay'
import { OriginChips } from './OriginChips'
import { parseAmount } from './nutrients'

type Props = {
  meal: Meal
  /** the local day (YYYY-MM-DD) the meal is on, and today's: with both the meal can move */
  date?: string
  today?: string
  /** called with the meal's new day when it was moved */
  onSaved: (moved?: string) => void
  onCancel: () => void
}

type Draft = { id: number; name: string; kcal: string; protein: string; carbs: string; fat: string }

function draftOf(it: MealItem): Draft {
  return { id: it.id, name: it.name, kcal: String(it.kcal), protein: String(it.protein_g), carbs: String(it.carbs_g), fat: String(it.fat_g) }
}

// Editing a meal with several items (any scanned meal): every item is listed,
// only the changed ones are sent, and items can be removed (nothing is deleted until Save meal, which sends
// the removals and the changes in one request). Removing the
// last one asks to delete the whole meal, never leaves an empty meal.
export function EditItems({ meal, date: startDate, today, onSaved, onCancel }: Props) {
  const [date, setDate] = useState(startDate)
  const [slot, setSlot] = useState<Slot>(meal.slot)
  const [origin, setOrigin] = useState<Origin[]>(meal.origins)
  const [drafts, setDrafts] = useState<Draft[]>(() => meal.items.map(draftOf))
  // Items are only taken out of the form here; the server hears about it on Save meal.
  const [original] = useState<Draft[]>(() => meal.items.map(draftOf))
  const [removed, setRemoved] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // null: not asking; 'last': the last item was removed; 'meal': Delete meal was tapped
  const [askDeleteMeal, setAskDeleteMeal] = useState<'last' | 'meal' | null>(null)
  const [deleteError, setDeleteError] = useState('')

  function change(id: number, patch: Partial<Draft>) {
    setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d)))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const changed = drafts.filter((d) => JSON.stringify(d) !== JSON.stringify(original.find((o) => o.id === d.id)))
    const items = []
    for (const d of changed) {
      const k = parseAmount(d.kcal)
      const p = parseAmount(d.protein)
      const c = parseAmount(d.carbs)
      const f = parseAmount(d.fat)
      if (k === null || p === null || c === null || f === null) {
        setError('Write calories and grams as plain numbers, like 62.5')
        return
      }
      items.push({ id: d.id, name: d.name, kcal: Math.round(k), protein_g: p, carbs_g: c, fat_g: f })
    }
    setBusy(true)
    setError('')
    const moved = date === startDate ? undefined : date
    try {
      // One request: removals and changes are applied together or not at all.
      await updateMealItems(meal.id, slot, items, removed, JSON.stringify(origin) === JSON.stringify(meal.origins) ? undefined : origin, moved)
      onSaved(moved)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  function remove(id: number) {
    setDrafts((ds) => ds.filter((d) => d.id !== id))
    setRemoved((r) => [...r, id])
  }

  async function removeMeal() {
    setBusy(true)
    setDeleteError('')
    try {
      await deleteMeal(meal.id)
      onSaved()
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  return (
    <form className="form card" onSubmit={(e) => void submit(e)}>
      <SlotAndDay slot={slot} onSlot={setSlot} date={date} today={today} onDate={setDate} />
      <OriginChips value={origin} onChange={setOrigin} />
      {drafts.map((d, i) => (
        <fieldset key={d.id} className="field">
          <label className="field">
            Item {i + 1}
            <input value={d.name} onChange={(e) => change(d.id, { name: e.target.value })} required maxLength={100} />
          </label>
          <div className="field-row">
            <label className="field">
              Energy (kcal) of item {i + 1}
              <input inputMode="decimal" value={d.kcal} onChange={(e) => change(d.id, { kcal: e.target.value })} required />
            </label>
            <label className="field">
              Protein (g) of item {i + 1}
              <input inputMode="decimal" value={d.protein} onChange={(e) => change(d.id, { protein: e.target.value })} required />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              Carbs (g) of item {i + 1}
              <input inputMode="decimal" value={d.carbs} onChange={(e) => change(d.id, { carbs: e.target.value })} required />
            </label>
            <label className="field">
              Fat (g) of item {i + 1}
              <input inputMode="decimal" value={d.fat} onChange={(e) => change(d.id, { fat: e.target.value })} required />
            </label>
          </div>
          <button
            type="button"
            className="button-text"
            disabled={busy}
            onClick={() => (drafts.length === 1 ? setAskDeleteMeal('last') : remove(d.id))}
          >
            Remove item {i + 1}
          </button>
        </fieldset>
      ))}
      {askDeleteMeal === 'last' && (
        <DeleteConfirm
          name={meal.name}
          question="Delete the whole meal?"
          yesLabel="Yes, delete the meal"
          busy={busy}
          error={deleteError}
          onYes={() => void removeMeal()}
          onKeep={() => setAskDeleteMeal(null)}
        />
      )}
      {askDeleteMeal === 'meal' && (
        <DeleteConfirm name={meal.name} busy={busy} error={deleteError} onYes={() => void removeMeal()} onKeep={() => setAskDeleteMeal(null)} />
      )}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button-primary" disabled={busy}>
        Save meal
      </button>
      <button type="button" className="button-text" onClick={onCancel}>
        Cancel
      </button>
      {askDeleteMeal === null && (
        <button type="button" className="button-text" disabled={busy} onClick={() => { setDeleteError(''); setAskDeleteMeal('meal') }}>
          Delete meal
        </button>
      )}
    </form>
  )
}
