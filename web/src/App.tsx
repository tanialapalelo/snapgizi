import { useEffect, useState } from 'react'
import { AddMeal } from './AddMeal'
import { AuthForm } from './AuthForm'
import { Cookie } from 'lucide-react'
import { formatDay, localDate, weekOf } from './day'
import { KcalRing } from './KcalRing'
import { MacroCard } from './MacroCard'
import { Nav, type Place } from './Nav'
import { Scan } from './Scan'
import { History } from './History'
import { Onboarding } from './Onboarding'
import { Settings } from './Settings'
import { WeightChip } from './WeightChip'
import { MealRow } from './MealRow'
import { SlotSections } from './SlotSections'
import { useWide } from './useWide'
import { WeekStrip } from './WeekStrip'
import { Workouts } from './Workouts'
import { getHistory, getMe, getToday, logOut, type DayTotals, type Slot, type Targets, type Today as TodayData, type User } from './api'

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
  // adding a meal by hand; `slot` is the slot row that was tapped, if any
  const [adding, setAdding] = useState<{ slot?: Slot } | null>(null)
  const [scanning, setScanning] = useState(false)
  const [history, setHistory] = useState(false)
  // a day the week strip opened straight into History
  const [openDate, setOpenDate] = useState<string | undefined>(undefined)
  const [past, setPast] = useState<DayTotals[]>([])
  const [settings, setSettings] = useState(false)
  const [editingMeal, setEditingMeal] = useState(false)
  // a meal on Today being edited in place, by id
  const [editingId, setEditingId] = useState<string | null>(null)
  // a workout form or confirm is open: the nav hides so it cannot cover the buttons
  const [workoutBusy, setWorkoutBusy] = useState(false)
  // Bumped when History is left: only then can the past days have changed.
  const [pastVersion, setPastVersion] = useState(0)
  // History starts again from its list when its own place is chosen while a day is open
  const [historyKey, setHistoryKey] = useState(0)
  // from 960px the rail stays on forms; on phones it hides so it cannot cover Save
  const wide = useWide()

  // Meals or the timezone may have changed on another screen, so every move
  // through the nav asks the server for Today again.
  function reload() {
    getToday().then(setDay).catch(() => setFailed(true))
  }

  function go(place: Place) {
    if (history && place !== 'history') setPastVersion((v) => v + 1) // meals may have been edited there
    setScanning(place === 'scan')
    setHistory(place === 'history')
    setSettings(place === 'settings')
    setAdding(place === 'manual' ? {} : null)
    setOpenDate(undefined)
    setEditingId(null)
    setWorkoutBusy(false)
    setEditingMeal(false)
    setHistoryKey((k) => k + 1)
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

  // The week strip's rings come from the days with meals; they follow Today.
  const loaded = day !== null
  useEffect(() => {
    if (!loaded) return
    const ctrl = new AbortController()
    getHistory(ctrl.signal).then(setPast).catch(() => undefined) // without them the rings are just empty
    return () => ctrl.abort()
  }, [loaded, pastVersion])

  // The saved meal is already counted by the server, so reload the day.
  function saved() {
    setAdding(null)
    setScanning(false)
    reload()
  }

  async function leave() {
    await logOut().catch(() => undefined)
    onLogOut()
  }
  if (scanning) {
    return (
      <Scan
        onSaved={saved}
        onCancel={() => setScanning(false)}
        today={day ? { eaten: day.totals.kcal, target: targets.kcal } : undefined}
      />
    )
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
          key={historyKey}
          openDate={openDate}
          onBack={() => { setHistory(false); setPastVersion((v) => v + 1); saved() }}
          onEditing={setEditingMeal}
        />
        {(wide || !editingMeal) && <Nav current={current} onGo={go} />}
      </>
    )
  }
  const totals = day?.totals ?? noMeals
  const meals = day?.meals ?? []
  const now = new Date()
  const eaten = Object.fromEntries(past.map((d) => [d.date, d.totals.kcal]))
  const todayDate = localDate(now, user.timezone)
  eaten[todayDate] = totals.kcal
  return (
    <>
      <main className="shell shell-wide">
        <header className="page-head">
          <p className="eyebrow">{formatDay(now, user.timezone)}</p>
          <div className="title-row">
            <h1>Today</h1>
            {meals.length > 0 && (
              <p className="count-pill">
                <Cookie size={18} strokeWidth={2} aria-hidden="true" />
                {meals.length === 1 ? '1 meal today' : `${meals.length} meals today`}
              </p>
            )}
          </div>
        </header>
        <WeekStrip
          week={weekOf(now, user.timezone)}
          eaten={eaten}
          target={targets.kcal}
          today={todayDate}
          onOpen={(date) => {
            setOpenDate(date)
            setHistory(true)
          }}
        />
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
                <button type="button" className="button-text" onClick={() => setAdding({})}>
                  + Add manually
                </button>
              )}
            </div>
            {adding && <AddMeal key={adding.slot ?? "any"} slot={adding.slot} onSaved={saved} onCancel={() => setAdding(null)} />}
            <SlotSections loading={day === null && !failed} meals={meals} timezone={user.timezone} onAdd={(slot) => setAdding({ slot })}
              renderMeal={(m) => (
                <MealRow
                  key={m.id}
                  meal={m}
                  timezone={user.timezone}
                  editing={editingId === m.id}
                  onEdit={() => setEditingId(m.id)}
                  // saving changes the totals, so Today loads again
                  onEdited={() => { setEditingId(null); reload() }}
                  onCancelEdit={() => setEditingId(null)}
                />
              )}
            />
            <Workouts workouts={day?.workouts ?? []} totalKcal={day?.workouts_kcal ?? 0} canAdd={day !== null} onChanged={reload} onBusy={setWorkoutBusy} />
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
      {(wide || (!adding && editingId === null && !workoutBusy)) && <Nav current={current} onGo={go} />}
    </>
  )
}
