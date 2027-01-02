import { useState, type FormEvent } from 'react'
import { ApiError, changePassword, saveTargets, setTimezone, type Targets } from './api'
import { parseAmount } from './nutrients'
import { Onboarding } from './Onboarding'
import { timezoneNames } from './timezones'
import { useBack } from './useBack'

type Props = {
  timezone: string
  targets: Targets
  onTargets: (targets: Targets) => void
  onTimezone: (timezone: string) => void
  onBack: () => void
  onLogOut: () => void
  logOutFailed: boolean
}

const notANumber = 'Write carbs and fat as plain numbers, like 62.5'

export function StillLoggedIn() {
  return (
    <p role="alert" className="alert">
      Logging out did not work. You are still logged in, so try again.
    </p>
  )
}

// Settings: edit the targets, re-run the suggestion, change the timezone, log out.
export function Settings({ timezone, targets, onTargets, onTimezone, onBack, onLogOut, logOutFailed }: Props) {
  const [rerun, setRerun] = useState(false)
  const [kcal, setKcal] = useState(String(targets.kcal))
  const [protein, setProtein] = useState(String(targets.protein_g))
  const [carbs, setCarbs] = useState(String(targets.carbs_g))
  const [fat, setFat] = useState(String(targets.fat_g))
  const [zone, setZone] = useState(timezone)
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function run(work: () => Promise<void>, done: string) {
    setError('')
    setMessage('')
    try {
      await work()
      setMessage(done)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
    }
  }

  function submitTargets(e: FormEvent) {
    e.preventDefault()
    const carbsG = parseAmount(carbs)
    const fatG = parseAmount(fat)
    if (carbsG === null || fatG === null) {
      setError(notANumber)
      return
    }
    void run(async () => {
      onTargets(await saveTargets({ kcal: Number(kcal), protein_g: Number(protein), carbs_g: carbsG, fat_g: fatG }))
    }, 'Targets saved')
  }

  function submitTimezone(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      await setTimezone(zone)
      onTimezone(zone)
    }, 'Timezone saved')
  }

  function submitPassword(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      await changePassword(password, newPassword)
      setPassword('')
      setNewPassword('')
    }, 'Password changed. Other devices are logged out')
  }

  useBack(rerun, () => setRerun(false))

  if (rerun) {
    return (
      <Onboarding
        onDone={(t) => {
          onTargets(t)
          setRerun(false)
        }}
      />
    )
  }

  return (
    <main className="shell settings">
      <header className="page-head">
        <h1>Settings</h1>
      </header>
      <form onSubmit={submitTargets} className="form card">
        <h2>Daily targets</h2>
        <label className="field">
          Calories per day (kcal)
          <input type="number" inputMode="numeric" value={kcal} required min={800} max={6000} onChange={(e) => setKcal(e.target.value)} />
        </label>
        <label className="field">
          Protein per day (g)
          <input type="number" inputMode="numeric" value={protein} required min={20} max={400} onChange={(e) => setProtein(e.target.value)} />
        </label>
        <label className="field">
          Carbs per day (g)
          <input type="text" inputMode="decimal" autoComplete="off" value={carbs} required onChange={(e) => setCarbs(e.target.value)} />
        </label>
        <label className="field">
          Fat per day (g)
          <input type="text" inputMode="decimal" autoComplete="off" value={fat} required onChange={(e) => setFat(e.target.value)} />
        </label>
        <button type="submit" className="button-primary">
          Save targets
        </button>
        <div className="center">
          <button type="button" className="button-text" onClick={() => setRerun(true)}>
            Suggest targets again
          </button>
        </div>
      </form>
      <form onSubmit={submitTimezone} className="form card">
        <h2>Timezone</h2>
        <label className="field">
          Your days start and end in this timezone
          <select value={zone} onChange={(e) => setZone(e.target.value)}>
            {timezoneNames(timezone).map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="button-primary">
          Save timezone
        </button>
      </form>
      <form onSubmit={submitPassword} className="form card">
        <h2>Password</h2>
        <label className="field">
          Current password
          <input type="password" autoComplete="current-password" value={password} required onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">
          New password (8 characters or more)
          <input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} required onChange={(e) => setNewPassword(e.target.value)} />
        </label>
        <button type="submit" className="button-primary">
          Change password
        </button>
      </form>
      {message && (
        <p role="status" className="status">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <footer className="account">
        <button type="button" className="button-text" onClick={onBack}>
          Back to Today
        </button>
        <button type="button" className="button-text" onClick={onLogOut}>
          Log out
        </button>
        {logOutFailed && <StillLoggedIn />}
      </footer>
    </main>
  )
}
