import { useState, type FormEvent } from 'react'
import { Calculator } from 'lucide-react'
import { addMeal, ApiError, deleteMeal, estimateMeal, updateMeal, type MealEstimate, type Meal, type Origin, type Slot } from './api'
import { addableDays } from './day'
import { DeleteConfirm } from './DeleteConfirm'
import { OriginChips } from './OriginChips'
import { slots, slotForHour } from './meals'
import { parseAmount } from './nutrients'

const TEXT_MAX = 300

type Props = {
  /** called with the day the new meal was added to, when that is not today */
  onSaved: (date?: string) => void
  onCancel: () => void
  /** a meal to edit; leave out to add a new one */
  meal?: Meal
  /** the slot a new meal starts on (default: by the hour) */
  slot?: Slot
  /** the day (YYYY-MM-DD) a new meal starts on (default: today) */
  date?: string
  /** today's local date: with it the form asks for the day */
  today?: string
}

// Typing a meal in by hand: name, calories, protein, and carbs and fat if you
// know them. Or describe it: the AI fills the same fields, and every one can
// still be changed. Nothing is saved until Save meal. The id is made once per form, so a retry after a failed save
// cannot create a second meal.
export function AddMeal({ onSaved, onCancel, meal, slot: startSlot, date: startDate, today }: Props) {
  const [id] = useState(() => meal?.id ?? crypto.randomUUID())
  const [slot, setSlot] = useState<Slot>(() => meal?.slot ?? startSlot ?? slotForHour(new Date().getHours()))
  const [date, setDate] = useState(startDate ?? today)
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

  // the description, for a new meal only
  const [text, setText] = useState('')
  const [estimating, setEstimating] = useState(false)
  const [estimated, setEstimated] = useState<MealEstimate | null>(null)
  const [estimateError, setEstimateError] = useState('')

  async function estimate() {
    setEstimateError('')
    if (text.trim() === '') {
      setEstimateError('Say what you ate first')
      return
    }
    setEstimating(true)
    try {
      const est = await estimateMeal(text.trim(), origin)
      // a name typed by hand stays; one from an earlier estimate follows the new one
      setName((n) => (n.trim() === '' || n === estimated?.name ? est.name : n))
      setKcal(String(est.kcal))
      setProtein(String(est.protein_g))
      setCarbs(String(est.carbs_g))
      setFat(String(est.fat_g))
      setEstimated(est)
      setError('')
    } catch (err) {
      setEstimateError(err instanceof ApiError ? err.message : 'The server is not reachable')
    } finally {
      setEstimating(false)
    }
  }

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
    // Today is left out: then the server notes the time as well.
    const otherDay = date === today ? undefined : date
    try {
      const body = { id, name, slot, kcal: Math.round(k), protein_g: p, carbs_g: c, fat_g: f, ...(otherDay && { date: otherDay }), ...(meal ? { origins: origin } : origin.length > 0 && { origins: origin }) }
      await (meal ? updateMeal(body) : addMeal(body))
      onSaved(otherDay)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  return (
    <form className="form card" onSubmit={(e) => void submit(e)}>
      {!meal && (
        <div className="describe">
          <label className="field">
            Describe it (optional)
            <textarea
              rows={2}
              value={text}
              maxLength={TEXT_MAX}
              placeholder="e.g. a plate of nasi goreng with a fried egg"
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button type="button" className="dashed" disabled={estimating || busy} onClick={() => void estimate()}>
            {estimating ? 'Estimating…' : 'Estimate with AI'}
            <Calculator size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {estimateError && (
            <p role="alert" className="alert">
              {estimateError}
            </p>
          )}
          <div role="status">
            {estimated && !estimating && !estimateError && (
              <>
                <p className="note">An estimate. Change any number below before you save.</p>
                <ul className="describe-items" aria-label="What the estimate counted">
                  {estimated.items.map((it, i) => (
                    <li key={i}>
                      <span>
                        {it.name} <small>{it.portion}</small>
                      </span>
                      <span>{it.kcal} kcal</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
      <label className="field">
        Meal
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
      </label>
      <div className="field-row">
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
        {today && (
          <label className="field">
            Day
            <input type="date" {...addableDays(today)} value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
        )}
      </div>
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
      <button type="submit" className="button-primary" disabled={busy || estimating}>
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
