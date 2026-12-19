import { useState, type FormEvent } from 'react'
import { ApiError, saveProfile, suggestTargets, type Stats, type Suggestion, type Targets } from './api'

type Props = { onDone: (targets: Targets) => void }

type Form = { sex: Stats['sex']; age: string; height: string; weight: string; activity: Stats['activity']; goal: Stats['goal'] }

const start: Form = { sex: 'female', age: '', height: '', weight: '', activity: 'light', goal: 'lose_fat' }

function toStats(f: Form): Stats {
  return {
    sex: f.sex,
    age: Number(f.age),
    height_cm: Number(f.height),
    weight_kg: Number(f.weight),
    activity: f.activity,
    goal: f.goal,
  }
}

// Two steps: your stats, then the suggested targets, which you can edit before saving.
export function Onboarding({ onDone }: Props) {
  const [form, setForm] = useState<Form>(start)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const [kcal, setKcal] = useState('')
  const [protein, setProtein] = useState('')
  const [carbs, setCarbs] = useState('')
  const [fat, setFat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable.')
    }
    setBusy(false)
  }

  function submitStats(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      const s = await suggestTargets(toStats(form))
      setSuggestion(s)
      setKcal(String(s.kcal))
      setProtein(String(s.protein_g))
      setCarbs(String(s.carbs_g))
      setFat(String(s.fat_g))
    })
  }

  function submitTargets(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      onDone(await saveProfile(toStats(form), { kcal: Number(kcal), protein_g: Number(protein), carbs_g: Number(carbs), fat_g: Number(fat) }))
    })
  }

  if (suggestion) {
    return (
      <main className="shell">
        <h1>Your targets</h1>
        <p className="lede">Suggested from your details. Change them if they do not feel right.</p>
        <form onSubmit={submitTargets} className="form">
          <label>
            Calories per day (kcal)
            <input type="number" inputMode="numeric" value={kcal} required min={800} max={6000} onChange={(e) => setKcal(e.target.value)} />
            <span className="why">{suggestion.kcal_why}</span>
          </label>
          <label>
            Protein per day (g)
            <input type="number" inputMode="numeric" value={protein} required min={20} max={400} onChange={(e) => setProtein(e.target.value)} />
            <span className="why">{suggestion.protein_why}</span>
          </label>
          <label>
            Carbs per day (g)
            <input type="number" inputMode="decimal" step="0.1" value={carbs} required min={0} max={1000} onChange={(e) => setCarbs(e.target.value)} />
            <span className="why">{suggestion.carbs_why}</span>
          </label>
          <label>
            Fat per day (g)
            <input type="number" inputMode="decimal" step="0.1" value={fat} required min={10} max={300} onChange={(e) => setFat(e.target.value)} />
            <span className="why">{suggestion.fat_why}</span>
          </label>
          <p className="note">These numbers are a guide, not medical advice.</p>
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy}>
            Save targets
          </button>
        </form>
        <button type="button" className="link" onClick={() => setSuggestion(null)}>
          Back to my details
        </button>
      </main>
    )
  }

  return (
    <main className="shell">
      <h1>About you</h1>
      <p className="lede">A few details so we can suggest daily targets.</p>
      <form onSubmit={submitStats} className="form">
        <label>
          Sex
          <select value={form.sex} onChange={(e) => set('sex', e.target.value as Stats['sex'])}>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label>
          Age
          <input type="number" inputMode="numeric" value={form.age} required min={14} max={100} onChange={(e) => set('age', e.target.value)} />
        </label>
        <label>
          Height (cm)
          <input type="number" inputMode="numeric" value={form.height} required min={120} max={230} onChange={(e) => set('height', e.target.value)} />
        </label>
        <label>
          Weight (kg)
          <input type="number" inputMode="decimal" step="0.1" value={form.weight} required min={30} max={250} onChange={(e) => set('weight', e.target.value)} />
        </label>
        <label>
          Activity
          <select value={form.activity} onChange={(e) => set('activity', e.target.value as Stats['activity'])}>
            <option value="sedentary">Mostly sitting</option>
            <option value="light">Light: exercise 1–3 days a week</option>
            <option value="moderate">Moderate: exercise 3–5 days a week</option>
            <option value="very_active">Very active: hard exercise most days</option>
          </select>
        </label>
        <label>
          Goal
          <select value={form.goal} onChange={(e) => set('goal', e.target.value as Stats['goal'])}>
            <option value="lose_fat">Lose fat</option>
            <option value="maintain">Maintain</option>
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          See my targets
        </button>
      </form>
    </main>
  )
}
