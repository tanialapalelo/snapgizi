import { useEffect, useState, type FormEvent } from 'react'
import { Weight } from 'lucide-react'
import { ApiError, getWeight, logWeight } from './api'
import { parseAmount } from './nutrients'
import { useBack } from './useBack'

// One tap on the row opens a field; saving logs today's weight, and logging
// again the same day overwrites it.
export function WeightChip() {
  const [kg, setKg] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const ctrl = new AbortController()
    getWeight(ctrl.signal)
      .then((w) => setKg(w.weight_kg))
      .catch(() => undefined) // the row just stays on "Log weight"
    return () => ctrl.abort()
  }, [])

  useBack(editing, () => setEditing(false))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const value = parseAmount(text)
    if (value === null) {
      setError('Write the weight as a plain number, like 70.5')
      return
    }
    try {
      setKg((await logWeight(value)).weight_kg)
      setEditing(false)
      setError('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        className="dashed"
        onClick={() => {
          setText(kg === null ? '' : String(kg))
          setEditing(true)
        }}
      >
        {kg === null ? 'Log weight' : `Weight ${kg} kg`}
        <Weight size={20} strokeWidth={1.5} aria-hidden="true" />
      </button>
    )
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="weight-form weight-log">
      <label className="field">
        Weight today (kg)
        <input type="text" inputMode="decimal" autoComplete="off" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" className="chip">
        Save weight
      </button>
      <button type="button" className="button-text" onClick={() => setEditing(false)}>
        Cancel
      </button>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
    </form>
  )
}
