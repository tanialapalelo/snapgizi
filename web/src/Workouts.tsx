import { useEffect, useState, type FormEvent } from 'react'
import {
  addWorkout, ApiError, deleteWorkout, estimateWorkout, logWeight, updateWorkout,
  type Workout, type WorkoutEstimate,
} from './api'
import { Plus } from 'lucide-react'
import { useBack } from './useBack'
import { DeleteConfirm } from './DeleteConfirm'
import { parseAmount } from './nutrients'
import { kcalBurned, parseMinutes } from './workoutMath'

const maxText = 200

// Workout and Details travel as one text: a link stays recognisable, the details after it act as the note.
function joinText(workout: string, details: string): string {
  return [workout.trim(), details.trim()].filter(Boolean).join(' ')
}
const badMinutes = 'Minutes: a whole number from 1 to 600'
const offline = 'The server is not reachable'

function message(err: unknown): string {
  return err instanceof ApiError ? err.message : offline
}

type Props = {
  workouts: Workout[]
  totalKcal: number
  /** false on a past day: workouts are only added to today */
  canAdd: boolean
  /** a workout was added, changed or deleted: load the day again */
  onChanged: () => void
  /** true while a form or confirm is open, so the screen can hide the nav */
  onBusy?: (busy: boolean) => void
}

type Mode = { kind: 'none' } | { kind: 'add' } | { kind: 'edit'; id: string }

// The Workouts section of a day. Burned kcal are shown, never counted: they do
// not touch "kcal left" or the targets. A day without workouts shows only "Add workout".
export function Workouts({ workouts, totalKcal, canAdd, onChanged, onBusy }: Props) {
  const [mode, setMode] = useState<Mode>({ kind: 'none' })
  const busy = mode.kind !== 'none'
  useEffect(() => {
    onBusy?.(busy)
    return () => onBusy?.(false)
  }, [busy, onBusy])

  function done() {
    setMode({ kind: 'none' })
    onChanged()
  }
  const cancel = () => setMode({ kind: 'none' })
  useBack(busy, cancel)

  if (workouts.length === 0 && !canAdd && !busy) return null
  return (
    <section aria-labelledby="workouts-title" className="workouts">
      <header className="section-head">
        <h2 id="workouts-title">Workouts</h2>
        {totalKcal > 0 && <p className="workouts-total">about {totalKcal} kcal burned</p>}
      </header>
      <ul>
        {workouts.map((w) =>
          mode.kind === 'edit' && mode.id === w.id ? (
            <li key={w.id}>
              <EditWorkout workout={w} onSaved={done} onCancel={cancel} />
            </li>
          ) : (
            <li key={w.id} className="workout">
              <button type="button" className="workout-row" disabled={busy} onClick={() => setMode({ kind: 'edit', id: w.id })}>
                <span className="workout-name">
                  {w.name} · {w.minutes} min
                </span>
                <span className="workout-kcal">about {w.kcal} kcal</span>
              </button>
            </li>
          ),
        )}
      </ul>
      {mode.kind === 'add' && <AddWorkout onSaved={done} onCancel={cancel} />}
      {canAdd && mode.kind === 'none' && (
        <button type="button" className="dashed" onClick={() => setMode({ kind: 'add' })}>
          Add workout
          <Plus size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </section>
  )
}

type Stage = { kind: 'ask' } | { kind: 'review'; estimate: WorkoutEstimate } | { kind: 'hand' }

// Add: say what you did (or paste a link), Estimate, check, Save. When the AI
// cannot help, the same form takes name, minutes and kcal typed by hand.
function AddWorkout({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  // made once per form: a retry after a failed save cannot add a second workout
  const [id] = useState(() => crypto.randomUUID())
  const [stage, setStage] = useState<Stage>({ kind: 'ask' })
  const [workout, setWorkout] = useState('')
  const [details, setDetails] = useState('')
  const [minutes, setMinutes] = useState('')
  const [fromLink, setFromLink] = useState(false)
  const [name, setName] = useState('')
  const [kcal, setKcal] = useState('')
  const [weightTenths, setWeightTenths] = useState<number | null>(null)
  const [weightText, setWeightText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function typeByHand(why: string) {
    setError(why)
    setStage({ kind: 'hand' })
  }

  async function estimate(e: FormEvent) {
    e.preventDefault()
    setError('')
    const given = minutes.trim() === '' ? undefined : parseMinutes(minutes)
    if (given === null) {
      setError(badMinutes)
      return
    }
    const text = joinText(workout, details)
    if (workout.trim() === '') {
      setError('Say what you did, or paste a link')
      return
    }
    if (text.length > maxText) {
      setError(`Workout and details together: up to ${maxText} characters`)
      return
    }
    setBusy(true)
    try {
      const est = await estimateWorkout(text, given)
      setName(est.name)
      if (est.minutes !== null) setMinutes(String(est.minutes))
      setFromLink(est.minutes_from_link)
      setWeightTenths(est.weight_tenths)
      setStage({ kind: 'review', estimate: est })
    } catch (err) {
      if (err instanceof ApiError && ['estimate_limit', 'estimate_unavailable', 'estimate_failed'].includes(err.code)) typeByHand(err.message)
      else setError(message(err)) // a failed video lookup stays here: add words and try again
    } finally {
      setBusy(false)
    }
  }

  async function saveWeight() {
    const kg = parseAmount(weightText)
    if (kg === null) {
      setError('Write the weight as a plain number, like 70.5')
      return
    }
    setBusy(true)
    try {
      const logged = (await logWeight(kg)).weight_kg
      setWeightTenths(logged === null ? null : Math.round(logged * 10))
      setError('')
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    const mins = parseMinutes(minutes)
    if (mins === null) {
      setError(badMinutes)
      return
    }
    if (name.trim() === '') {
      setError('Give the workout a name')
      return
    }
    let body
    if (stage.kind === 'review') {
      if (weightTenths === null) {
        setError('Log your weight first: kcal burned need it.')
        return
      }
      const est = stage.estimate
      body = { id, name: name.trim(), minutes: mins, met_tenths: est.met_tenths, had_note: est.had_note, ...(est.video_id && { video_id: est.video_id }) }
    } else {
      const kcalNum = parseAmount(kcal)
      if (kcalNum === null || !Number.isInteger(kcalNum)) {
        setError('Kcal: a whole number')
        return
      }
      body = { id, name: name.trim(), minutes: mins, kcal: kcalNum }
    }
    setBusy(true)
    try {
      await addWorkout(body)
      onSaved()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }

  if (stage.kind === 'ask') {
    return (
      <form className="form card" onSubmit={(e) => void estimate(e)}>
        <label className="field">
          Workout
          <input value={workout} onChange={(e) => setWorkout(e.target.value)} maxLength={maxText} placeholder="swimming, or a YouTube link" autoComplete="off" />
        </label>
        <label className="field">
          Minutes (optional with a link that has a start time)
          <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} autoComplete="off" />
        </label>
        <label className="field">
          Details (optional)
          <input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={maxText} placeholder="freestyle, easy pace" autoComplete="off" />
        </label>
        <p className="note">Workout and details together: up to {maxText} characters.</p>
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button-primary" disabled={busy}>
          Estimate calories with AI
        </button>
        <button type="button" className="button-text" disabled={busy} onClick={() => setStage({ kind: 'hand' })}>
          Type kcal myself
        </button>
        <button type="button" className="button-text" onClick={onCancel}>
          Cancel
        </button>
      </form>
    )
  }

  const hand = stage.kind === 'hand'
  const mins = parseMinutes(minutes)
  const shown = !hand && weightTenths !== null && mins !== null ? kcalBurned(stage.estimate.met_tenths, weightTenths, mins) : null
  const needWeight = !hand && weightTenths === null
  return (
    <form className="form card" onSubmit={(e) => void save(e)}>
      <label className="field">
        Workout
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <label className="field">
        Minutes
        <input inputMode="numeric" value={minutes} onChange={(e) => { setMinutes(e.target.value); setFromLink(false) }} required autoComplete="off" />
      </label>
      {fromLink && <p className="note">from your link</p>}
      {hand && (
        <label className="field">
          Energy burned (kcal)
          <input inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} required autoComplete="off" />
        </label>
      )}
      {!hand && !needWeight && (
        <p className="workout-estimate">{shown === null ? 'Add the minutes to see the estimate' : `about ${shown} kcal`}</p>
      )}
      {needWeight && (
        <div className="weight-form">
          <label className="field">
            Weight today (kg), for the estimate
            <input inputMode="decimal" autoComplete="off" value={weightText} onChange={(e) => setWeightText(e.target.value)} />
          </label>
          <button type="button" className="chip" disabled={busy} onClick={() => void saveWeight()}>
            Save weight
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button-primary" disabled={busy || needWeight}>
        Save workout
      </button>
      {hand && (
        <button type="button" className="button-text" disabled={busy} onClick={() => { setError(''); setStage({ kind: 'ask' }) }}>
          Use AI instead
        </button>
      )}
      <button type="button" className="button-text" onClick={onCancel}>
        Cancel
      </button>
    </form>
  )
}

// Change a saved workout's name and minutes (kcal too when it was typed by hand), or delete it after a confirm.
function EditWorkout({ workout: w, onSaved, onCancel }: { workout: Workout; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(w.name)
  const [minutes, setMinutes] = useState(String(w.minutes))
  const [kcal, setKcal] = useState(String(w.kcal))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [askDelete, setAskDelete] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    const mins = parseMinutes(minutes)
    if (mins === null) {
      setError(badMinutes)
      return
    }
    const kcalNum = parseAmount(kcal)
    if (w.hand_typed && (kcalNum === null || !Number.isInteger(kcalNum))) {
      setError('Kcal: a whole number')
      return
    }
    setBusy(true)
    try {
      await updateWorkout(w.id, { name: name.trim(), minutes: mins, ...(w.hand_typed && kcalNum !== null && { kcal: kcalNum }) })
      onSaved()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    setError('')
    try {
      await deleteWorkout(w.id)
      onSaved()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }

  return (
    <form className="form card" onSubmit={(e) => void save(e)}>
      <label className="field">
        Workout
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <label className="field">
        Minutes
        <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} required autoComplete="off" />
      </label>
      {w.hand_typed && (
        <label className="field">
          Energy burned (kcal)
          <input inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} required autoComplete="off" />
        </label>
      )}
      {askDelete && <DeleteConfirm name={w.name} busy={busy} error={error} onYes={() => void remove()} onKeep={() => setAskDelete(false)} />}
      {error && !askDelete && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button-primary" disabled={busy}>
        Save workout
      </button>
      <button type="button" className="button-text" onClick={onCancel}>
        Cancel
      </button>
      {!askDelete && (
        <button type="button" className="button-text" disabled={busy} onClick={() => { setError(''); setAskDelete(true) }}>
          Delete workout
        </button>
      )}
    </form>
  )
}
