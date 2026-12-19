import { useId, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import type { Nutrient } from './NutrientBar'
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
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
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
        <p className="step">Step 2 of 2</p>
        <h1>Your targets</h1>
        <p className="lede">Suggested from your details. Change any number that does not feel right.</p>
        <form onSubmit={submitTargets} className="form">
          <div className="plate">
            <Target nutrient="kcal" label="Calories per day (kcal)" why={suggestion.kcal_why}>
              {(props) => <input {...props} type="number" inputMode="numeric" value={kcal} required min={800} max={6000} onChange={(e) => setKcal(e.target.value)} />}
            </Target>
            <Target nutrient="protein" label="Protein per day (g)" why={suggestion.protein_why}>
              {(props) => <input {...props} type="number" inputMode="numeric" value={protein} required min={20} max={400} onChange={(e) => setProtein(e.target.value)} />}
            </Target>
            <Target nutrient="carbs" label="Carbs per day (g)" why={suggestion.carbs_why}>
              {(props) => <input {...props} type="number" inputMode="decimal" step="0.1" value={carbs} required min={0} max={1000} onChange={(e) => setCarbs(e.target.value)} />}
            </Target>
            <Target nutrient="fat" label="Fat per day (g)" why={suggestion.fat_why}>
              {(props) => <input {...props} type="number" inputMode="decimal" step="0.1" value={fat} required min={10} max={300} onChange={(e) => setFat(e.target.value)} />}
            </Target>
          </div>
          <p className="note">These numbers are a guide, not medical advice.</p>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          <button type="submit" className="button-primary" disabled={busy}>
            Save targets
          </button>
        </form>
        <button type="button" className="button-text" onClick={() => setSuggestion(null)}>
          Back to my details
        </button>
      </main>
    )
  }

  return (
    <main className="shell">
      <p className="step">Step 1 of 2</p>
      <h1>About you</h1>
      <p className="lede">A few details to suggest your daily targets</p>
      <form onSubmit={submitStats} className="form">
        <label className="field">
          Sex
          <select value={form.sex} onChange={(e) => set('sex', e.target.value as Stats['sex'])}>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <div className="field-row">
          <label className="field">
            Age
            <input type="number" inputMode="numeric" value={form.age} required min={14} max={100} onChange={(e) => set('age', e.target.value)} />
          </label>
          <label className="field">
            Height (cm)
            <input type="number" inputMode="numeric" value={form.height} required min={120} max={230} onChange={(e) => set('height', e.target.value)} />
          </label>
          <label className="field">
            Weight (kg)
            <input type="number" inputMode="decimal" step="0.1" value={form.weight} required min={30} max={250} onChange={(e) => set('weight', e.target.value)} />
          </label>
        </div>
        <label className="field">
          Activity
          <select value={form.activity} onChange={(e) => set('activity', e.target.value as Stats['activity'])}>
            <option value="sedentary">Mostly sitting</option>
            <option value="light">Light: exercise 1–3 days a week</option>
            <option value="moderate">Moderate: exercise 3–5 days a week</option>
            <option value="very_active">Very active: hard exercise most days</option>
          </select>
        </label>
        <label className="field">
          Goal
          <select value={form.goal} onChange={(e) => set('goal', e.target.value as Stats['goal'])}>
            <option value="lose_fat">Lose fat</option>
            <option value="maintain">Maintain</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button-primary" disabled={busy}>
          See my targets
        </button>
      </form>
    </main>
  )
}

type InputProps = { id: string; 'aria-describedby': string }

// One editable target: a tick in the nutrient's tone, the number, and why.
function Target({ nutrient, label, why, children }: { nutrient: Nutrient; label: string; why: string; children: (props: InputProps) => ReactNode }) {
  const id = useId()
  const tone = { '--bar-tone': `var(--color-${nutrient})` } as CSSProperties
  return (
    <div className="target" style={tone}>
      <label className="target-label" htmlFor={id}>
        {label}
      </label>
      {children({ id, 'aria-describedby': `${id}-why` })}
      <p className="why" id={`${id}-why`}>
        {why}
      </p>
    </div>
  )
}
