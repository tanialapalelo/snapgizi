import { useState } from 'react'
import { addScannedMeal, ApiError, type Slot } from './api'
import { slots, slotForHour } from './meals'
import { formatAmount } from './nutrients'
import { applyAnswers, mealTotals, type ScanReply } from './scanReply'

type Props = { reply: ScanReply; onSaved: () => void; onBack: () => void }

// Check meal: what the AI saw, up to two tap questions, the slot, then Save.
// Answers change the numbers here, with no second AI call.
export function CheckMeal({ reply, onSaved, onBack }: Props) {
  // The id is made once, so a retry after a failed save cannot create a second meal.
  const [id] = useState(() => crypto.randomUUID())
  const [slot, setSlot] = useState<Slot>(() => slotForHour(new Date().getHours()))
  // The first option of every question is the AI's best guess.
  const [answers, setAnswers] = useState<number[]>(() => reply.questions.map(() => 0))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const items = applyAnswers(reply.items, reply.questions, answers)
  const total = mealTotals(items)

  async function save() {
    setBusy(true)
    setError('')
    try {
      await addScannedMeal({ id, slot, items, thumbnail: reply.thumbnail })
      onSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  return (
    <main className="shell check">
      <header className="page-head">
        <button type="button" className="button-text" onClick={onBack}>
          ← Photos
        </button>
        <h1>Check meal</h1>
      </header>
      {reply.thumbnail && <img className="check-photo" src={`data:image/jpeg;base64,${reply.thumbnail}`} alt="Your meal" />}
      <section className="card" aria-label="Total">
        <p className="check-total">
          {total.kcal} <small>kcal</small>
        </p>
        <p className="meal-macros" aria-label="Protein, carbs and fat">
          <span data-macro="protein"><span className="dot" aria-hidden="true" />Protein {formatAmount(total.protein_g)} g</span>
          <span data-macro="carbs"><span className="dot" aria-hidden="true" />Carbs {formatAmount(total.carbs_g)} g</span>
          <span data-macro="fat"><span className="dot" aria-hidden="true" />Fat {formatAmount(total.fat_g)} g</span>
        </p>
      </section>
      <ul className="check-items" aria-label="Items">
        {items.map((it, i) => (
          <li key={i}>
            <span>
              {it.name}
              {it.uncertain && <span className="chip-estimate">estimate</span>}
              <small>{it.portion}</small>
            </span>
            <span>{it.kcal} kcal</span>
          </li>
        ))}
      </ul>
      {reply.questions.map((q, qi) => (
        <fieldset key={qi} className="question">
          <legend>{q.text}</legend>
          <div className="chips">
            {q.options.map((o, oi) => (
              <button
                key={oi}
                type="button"
                className="chip"
                aria-pressed={answers[qi] === oi}
                onClick={() => setAnswers((a) => a.map((v, i) => (i === qi ? oi : v)))}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset className="question">
        <legend>Meal</legend>
        <div className="chips">
          {slots.map((s) => (
            <button key={s.slot} type="button" className="chip" aria-pressed={slot === s.slot} onClick={() => setSlot(s.slot)}>
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <button type="button" className="button-primary" disabled={busy} onClick={() => void save()}>
        Save
      </button>
    </main>
  )
}
