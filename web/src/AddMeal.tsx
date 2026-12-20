import { useState, type FormEvent } from 'react'
import { addMeal, ApiError, type Slot } from './api'
import { slots, slotForHour } from './meals'
import { parseAmount } from './nutrients'

type Props = { onSaved: () => void; onCancel: () => void }

// Typing a meal in by hand: name, calories, protein, and carbs and fat if you
// know them. The id is made once per form, so a retry after a failed save
// cannot create a second meal.
export function AddMeal({ onSaved, onCancel }: Props) {
  const [id] = useState(() => crypto.randomUUID())
  const [slot, setSlot] = useState<Slot>(() => slotForHour(new Date().getHours()))
  const [name, setName] = useState('')
  const [kcal, setKcal] = useState('')
  const [protein, setProtein] = useState('')
  const [carbs, setCarbs] = useState('')
  const [fat, setFat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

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
      await addMeal({ id, name, slot, kcal: Math.round(k), protein_g: p, carbs_g: c, fat_g: f })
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
    </form>
  )
}
