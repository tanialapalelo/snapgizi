import { Pencil, X } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { addScannedMeal, ApiError, type Origin, type Slot } from './api'
import { addableDays, weekdayName } from './day'
import { OriginTags } from './OriginChips'
import { slots, slotForHour } from './meals'
import { formatAmount, leftOrOver, parseAmount } from './nutrients'
import { applyAnswers, mealTotals, type ScanReply } from './scanReply'
import { ThumbCrop } from './ThumbCropper'
import { cropThumbnail, defaultCrop, isDefaultCrop, type Crop } from './thumbCrop'

type Props = {
  reply: ScanReply
  /** The user's own photo as an object URL: held in memory only, never stored. */
  photoUrl?: string
  /** Today's kcal so far and the target, for the "Today after this" line. */
  today?: { eaten: number; target: number }
  /** What the user said on the Scan screen, saved with the meal. */
  origins?: Origin[]
  /** today's local date, for the Day field */
  todayDate: string
  /** the day (YYYY-MM-DD) the meal starts on (default: today) */
  date?: string
  /** called with the day the meal was added to, when that is not today */
  onSaved: (date?: string) => void
  onBack: () => void
}

const macros = [
  { macro: 'carbs', label: 'Carbs', field: 'carbs_g' },
  { macro: 'protein', label: 'Protein', field: 'protein_g' },
  { macro: 'fat', label: 'Fat', field: 'fat_g' },
] as const

type Edit = { name: string; kcal: string }

// Check meal: the photo fills the top, the result is a sheet over the lower part.
// Answers and ticks change the numbers here, with no second AI call.
export function CheckMeal({ reply, photoUrl, today, origins = [], todayDate, date: startDate, onSaved, onBack }: Props) {
  // The id is made once, so a retry after a failed save cannot create a second meal.
  const [id] = useState(() => crypto.randomUUID())
  const [slot, setSlot] = useState<Slot>(() => slotForHour(new Date().getHours()))
  const [date, setDate] = useState(startDate ?? todayDate)
  const otherDay = date === todayDate ? undefined : date
  // The first option of every question is the AI's best guess.
  const [answers, setAnswers] = useState<number[]>(() => reply.questions.map(() => 0))
  const [ticked, setTicked] = useState<boolean[]>(() => reply.items.map(() => true))
  const [editing, setEditing] = useState(false)
  const [edits, setEdits] = useState<Record<number, Edit>>({})
  const [crop, setCrop] = useState<Crop>(defaultCrop)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const answered = applyAnswers(reply.items, reply.questions, answers)
  // An edited kcal moves the grams with it, so the macros stay in proportion.
  const items = answered.map((it, i) => {
    const e = edits[i]
    if (!e) return it
    const kcal = parseAmount(e.kcal)
    const ratio = kcal === null || it.kcal === 0 ? 1 : kcal / it.kcal
    const scale = (g: number) => Math.round(g * ratio * 10) / 10
    return {
      ...it,
      name: e.name.trim() || it.name,
      kcal: kcal === null ? it.kcal : Math.round(kcal),
      protein_g: scale(it.protein_g),
      carbs_g: scale(it.carbs_g),
      fat_g: scale(it.fat_g),
    }
  })
  const chosen = items.filter((_, i) => ticked[i])
  const total = mealTotals(chosen)
  const slotLabel = slots.find((s) => s.slot === slot)?.label ?? ''
  const photo = photoUrl ?? (reply.thumbnail ? `data:image/jpeg;base64,${reply.thumbnail}` : '')

  function edit(i: number, patch: Partial<Edit>) {
    const it = answered[i]
    if (!it) return
    setEdits((all) => ({ ...all, [i]: { name: it.name, kcal: String(it.kcal), ...all[i], ...patch } }))
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      // Untouched, the thumbnail the scan made is kept; moved or zoomed, it is cut again from the photo in memory.
      const thumbnail = photoUrl && !isDefaultCrop(crop) ? await cropThumbnail(photoUrl, crop) : reply.thumbnail
      await addScannedMeal({ id, slot, items: chosen, thumbnail, ...(otherDay && { date: otherDay }), ...(origins.length > 0 && { origins }) })
      onSaved(otherDay)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  const noun = chosen.length === 1 ? 'item' : 'items'
  return (
    <main className="check">
      <h1 className="visually-hidden">Check meal</h1>
      {photo && <img className="check-photo" src={photo} alt="Your meal" />}
      <button type="button" className="button-round check-close" aria-label="Close" onClick={onBack}>
        <X size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {createPortal(
        // Rendered on <body>: `.shell` has an entrance transform, which would
        // make a fixed sheet inside it centre on the page, not the screen.
        <section className="check-sheet" role="region" aria-label="Result">
          <header className="check-head">
            <p className="check-total">
              {total.kcal} <span>kcal</span>
            </p>
            <p className="check-count">
              {chosen.length} {noun}
              <OriginTags origins={origins} />
            </p>
          </header>
          <dl className="tiles" aria-label="Carbs, protein and fat">
            {macros.map((m) => (
              <div key={m.macro} data-macro={m.macro}>
                <dt>{m.label}</dt>
                <dd>{formatAmount(total[m.field])}g</dd>
              </div>
            ))}
          </dl>
          <div className="check-scroll">
            <div className="section-head">
              <h2>Items</h2>
              <button type="button" onClick={() => setEditing((e) => !e)}>
                {editing ? 'Done' : 'Edit items'}
                {!editing && <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            </div>
            <ul className="check-items" aria-label="Items">
              {items.map((it, i) => (
                <li key={i} data-ticked={ticked[i]}>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={ticked[i] ?? false}
                      aria-label={`${it.name}, ${it.kcal} kcal`}
                      onChange={() => setTicked((t) => t.map((v, j) => (j === i ? !v : v)))}
                    />
                    <span className="check-round" aria-hidden="true" />
                    <span className="check-name">
                      {it.name}
                      {it.uncertain && <span className="chip-estimate">estimate</span>}
                      <small>{it.portion}</small>
                    </span>
                    <span className="check-kcal">{it.kcal} kcal</span>
                  </label>
                  {editing && (
                    <div className="check-edit">
                      <input aria-label={`${it.name} name`} value={edits[i]?.name ?? it.name} onChange={(e) => edit(i, { name: e.target.value })} />
                      <input
                        aria-label={`${it.name} kcal`}
                        inputMode="decimal"
                        value={edits[i]?.kcal ?? String(it.kcal)}
                        onChange={(e) => edit(i, { kcal: e.target.value })}
                      />
                    </div>
                  )}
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
            {photoUrl && (
              <fieldset className="question">
                <legend>Thumbnail</legend>
                <ThumbCrop photoUrl={photoUrl} crop={crop} onChange={setCrop} />
              </fieldset>
            )}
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
            <label className="field check-day">
              Day
              <input type="date" {...addableDays(todayDate)} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            {today && !otherDay && (
              <p className="check-today">
                Today after this: {today.eaten + total.kcal} of {today.target} kcal, {leftOrOver(today.eaten + total.kcal, today.target, 'kcal')}
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          <div className="check-actions">
            <button type="button" className="button-primary" disabled={busy || chosen.length === 0 || date === ''} onClick={() => void save()}>
              Add to {slotLabel}{otherDay && ` on ${weekdayName(otherDay)}`} · {total.kcal} kcal
            </button>
          </div>
        </section>,
        document.body,
      )}
    </main>
  )
}
