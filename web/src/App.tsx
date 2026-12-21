import { useEffect, useState } from 'react'
import { AddMeal } from './AddMeal'
import { AuthForm } from './AuthForm'
import { formatDay } from './day'
import { KcalRing } from './KcalRing'
import { MacroCard } from './MacroCard'
import { MealMacros, MealThumb } from './MealFacts'
import { Nav, type Place } from './Nav'
import { Scan } from './Scan'
import { History } from './History'
import { Onboarding } from './Onboarding'
import { Settings } from './Settings'
import { WeightChip } from './WeightChip'
import { PlateArt } from './PlateArt'
import { getMe, getToday, logOut, type Targets, type Today as TodayData, type User } from './api'
import { groupBySlot } from './meals'

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'out' } | { kind: 'in'; user: User }

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    const ctrl = new AbortController()
    getMe(ctrl.signal)
      .then((user) => setState(user ? { kind: 'in', user } : { kind: 'out' }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setState({ kind: 'error' })
      })
    return () => ctrl.abort()
  }, [])

  if (state.kind === 'loading') {
    return (
      <main className="shell">
        <p role="status" className="status">Loading…</p>
      </main>
    )
  }
  if (state.kind === 'error') {
    return (
      <main className="shell">
        <p role="status" className="status">The server is not reachable</p>
      </main>
    )
  }
  if (state.kind === 'out') {
    return <AuthForm onDone={(user) => setState({ kind: 'in', user })} />
  }
  const { user } = state
  if (!user.targets) {
    return <Onboarding onDone={(targets) => setState({ kind: 'in', user: { ...user, targets } })} />
  }
  return (
    <Today
      user={user}
      targets={user.targets}
      onTargets={(targets) => setState({ kind: 'in', user: { ...user, targets } })}
      onTimezone={(timezone) => setState({ kind: 'in', user: { ...user, timezone } })}
      onLogOut={() => setState({ kind: 'out' })}
    />
  )
}

const noMeals: TodayData['totals'] = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }

// Today: the day's totals against the targets, and its meals by slot.
type TodayProps = {
  user: User
  targets: Targets
  onTargets: (targets: Targets) => void
  onTimezone: (timezone: string) => void
  onLogOut: () => void
}

function Today({ user, targets, onTargets, onTimezone, onLogOut }: TodayProps) {
  const [day, setDay] = useState<TodayData | null>(null)
  const [failed, setFailed] = useState(false)
  const [adding, setAdding] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [history, setHistory] = useState(false)
  const [settings, setSettings] = useState(false)
  const [editingMeal, setEditingMeal] = useState(false)

  // Meals or the timezone may have changed on another screen, so every move
  // through the nav asks the server for Today again.
  function reload() {
    getToday().then(setDay).catch(() => setFailed(true))
  }

  function go(place: Place) {
    setScanning(place === 'scan')
    setHistory(place === 'history')
    setSettings(place === 'settings')
    setAdding(place === 'manual')
    if (place === 'today') reload()
  }
  const current: Place = settings ? 'settings' : history ? 'history' : 'today'

  useEffect(() => {
    const ctrl = new AbortController()
    getToday(ctrl.signal)
      .then(setDay)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setFailed(true)
      })
    return () => ctrl.abort()
  }, [])

  // The saved meal is already counted by the server, so reload the day.
  function saved() {
    setAdding(false)
    setScanning(false)
    reload()
  }

  async function leave() {
    await logOut().catch(() => undefined)
    onLogOut()
  }
  if (scanning) {
    return <Scan onSaved={saved} onCancel={() => setScanning(false)} />
  }
  if (settings) {
    return (
      <>
        <Settings
          timezone={user.timezone}
          targets={targets}
          onTargets={onTargets}
          // The days moved with the timezone, so Today loads again when it comes back.
          onTimezone={onTimezone}
          onBack={() => { setSettings(false); saved() }}
          onLogOut={() => void leave()}
        />
        <Nav current={current} onGo={go} />
      </>
    )
  }
  if (history) {
    return (
      <>
        <History
          timezone={user.timezone}
          targets={targets}
          onBack={() => { setHistory(false); saved() }}
          onEditing={setEditingMeal}
        />
        {!editingMeal && <Nav current={current} onGo={go} />}
      </>
    )
  }
  const totals = day?.totals ?? noMeals
  const groups = groupBySlot(day?.meals ?? [])
  return (
    <>
      <main className="shell shell-wide">
        <header className="page-head">
          <p className="eyebrow">{formatDay(new Date(), user.timezone)}</p>
          <h1>Today</h1>
        </header>
        <div className="today-grid">
          <div className="today-side">
            <KcalRing eaten={totals.kcal} target={targets.kcal} />
            <div className="macros">
              <MacroCard macro="protein" label="Protein" eaten={totals.protein_g} target={targets.protein_g} />
              <MacroCard macro="carbs" label="Carbs" eaten={totals.carbs_g} target={targets.carbs_g} />
              <MacroCard macro="fat" label="Fat" eaten={totals.fat_g} target={targets.fat_g} />
            </div>
            {failed && (
              <p role="alert" className="alert">
                Today could not be loaded. Reload to try again.
              </p>
            )}
            <div className="center">
              <WeightChip />
            </div>
          </div>
          <section aria-labelledby="meals-title" className="today-meals">
            <div className="section-head">
              <h2 id="meals-title">Meals</h2>
              {!adding && (
                <button type="button" className="button-text" onClick={() => setAdding(true)}>
                  + Add manually
                </button>
              )}
            </div>
            {adding && <AddMeal onSaved={saved} onCancel={() => setAdding(false)} />}
            {day && groups.length === 0 && !adding && (
              <p className="empty">
                <PlateArt />
                Nothing logged yet
              </p>
            )}
            {groups.map((g) => (
              <section key={g.slot} aria-label={g.label} className="slot">
                <h3>{g.label}</h3>
                <ul>
                  {g.meals.map((m) => (
                    <li key={m.id} className="meal-row">
                      <MealThumb meal={m} />
                      <span className="meal-main">
                        <span>{m.name}</span>
                        <MealMacros meal={m} />
                      </span>
                      <span className="meal-kcal">{m.kcal} kcal</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </section>
        </div>
        <footer className="account">
          <p>
            Logged in as <span>{user.email}</span>
          </p>
          <button type="button" className="button-text" onClick={() => void leave()}>
            Log out
          </button>
        </footer>
      </main>
      {!adding && <Nav current={current} onGo={go} />}
    </>
  )
}
