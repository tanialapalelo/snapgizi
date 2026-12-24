import { useState, type FormEvent } from 'react'
import { addMeal, ApiError, deleteMeal, updateMeal, type Meal, type Origin, type Slot } from './api'
import { DeleteConfirm } from './DeleteConfirm'
import { OriginChips } from './OriginChips'
import { slots, slotForHour } from './meals'
import { parseAmount } from './nutrients'

type Props = { onSaved: () => void; onCancel: () => void; /** a meal to edit; leave out to add a new one */ meal?: Meal; /** the slot a new meal starts on (default: by the hour) */ slot?: Slot }

// Typing a meal in by hand: name, calories, protein, and carbs and fat if you
// know them. The id is made once per form, so a retry after a failed save
// cannot create a second meal.
export function AddMeal({ onSaved, onCancel, meal, slot: startSlot }: Props) {
  const [id] = useState(() => meal?.id ?? crypto.randomUUID())
  const [slot, setSlot] = useState<Slot>(() => meal?.slot ?? startSlot ?? slotForHour(new Date().getHours()))
  const [name, setName] = useState(meal?.name ?? '')
  const [kcal, setKcal] = useState(meal ? String(meal.kcal) : '')
  const [protein, setProtein] = useState(meal ? String(meal.protein_g) : '')
  const [carbs, setCarbs] = useState(meal ? String(meal.carbs_g) : '')
  const [fat, setFat] = useState(meal ? String(meal.fat_g) : '')
  const [origin, setOrigin] = useState<Origin[]>(meal?.origins ?? [])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [askDelete, setAskDelete] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  async function remove() {
    if (!meal) return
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

  async function submit(e: FormEvent) {
    e.preventDefault()
    const k = parseAmount(kcal)
    const p = parseAmount(protein)
    const c = carbs.trim() === '' ? undefined : parseAmount(carbs)
    const f = fat.trim() === '' ? undefined : parseAmount(fat)
    if (k === null || p === null || c === null || f === null) {
      setError('Write calories and grams as plain numbers, like 62.5')
      return
    }
    setBusy(true)
    setError('')
    try {
      const body = { id, name, slot, kcal: Math.round(k), protein_g: p, carbs_g: c, fat_g: f, ...(meal ? { origins: origin } : origin.length > 0 && { origins: origin }) }
      await (meal ? updateMeal(body) : addMeal(body))
      onSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  return (
    <form className="form card" onSubmit={(e) => void submit(e)}>
      <label className="field">
        Meal
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
      </label>
      <label className="field">
        Slot
        <select value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
          {slots.map((s) => (
            <option key={s.slot} value={s.slot}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <OriginChips value={origin} onChange={setOrigin} />
      <div className="field-row">
        <label className="field">
          Energy (kcal)
          <input inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} required />
        </label>
        <label className="field">
          Protein (g)
          <input inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} required />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          Carbs (g, optional)
          <input inputMode="decimal" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
        </label>
        <label className="field">
          Fat (g, optional)
          <input inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} />
        </label>
      </div>
      {meal && askDelete && (
        <DeleteConfirm name={meal.name} busy={busy} error={deleteError} onYes={() => void remove()} onKeep={() => setAskDelete(false)} />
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
      {meal && !askDelete && (
        <button type="button" className="button-text" disabled={busy} onClick={() => { setDeleteError(''); setAskDelete(true) }}>
          Delete meal
        </button>
      )}
    </form>
  )
}
