import { useEffect, useState } from 'react'
import { AddMeal } from './AddMeal'
import { AuthForm } from './AuthForm'
import { formatDay, localDate, weekOf } from './day'
import { DaySummary } from './DaySummary'
import { Nav, type Place } from './Nav'
import { Scan } from './Scan'
import { History } from './History'
import { Onboarding } from './Onboarding'
import { Settings, StillLoggedIn } from './Settings'
import { DayForm, EditMeal } from './EditMeal'
import { MealCards } from './MealCards'
import { TodayHead } from './PageHead'
import { useBack } from './useBack'
import { useWide } from './useWide'
import { WeekStrip } from './WeekStrip'
import { WeightChip } from './WeightChip'
import { Workouts } from './Workouts'
import { getHistory, getMe, getToday, logOut, onLoginEnded, type DayTotals, type Slot, type Targets, type Today as TodayData, type User } from './api'

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'out'; ended?: boolean } | { kind: 'in'; user: User }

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

  // the server no longer knows this login: say so once, not on every button
  useEffect(() => onLoginEnded(() => setState({ kind: 'out', ended: true })), [])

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
    return <AuthForm notice={state.ended ? 'Your login has ended. Log in again' : undefined} onDone={(user) => setState({ kind: 'in', user })} />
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
  const [adding, setAdding] = useState<{ slot?: Slot; date?: string } | null>(null)
  const [scanning, setScanning] = useState<{ date?: string } | null>(null)
  // the past day that is open: Scan and Manual in the nav then add to it
  const [viewing, setViewing] = useState<string | null>(null)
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
  // logging out failed
  const [stayed, setStayed] = useState(false)
  // from 960px the rail stays on forms; on phones it hides so it cannot cover Save
  const wide = useWide()
  const editing = day?.meals.find((m) => m.id === editingId)
  const formOpen = adding !== null || editing !== undefined

  const now = new Date()
  const todayDate = localDate(now, user.timezone)

  // Meals or the timezone may have changed on another screen, so every move
  // through the nav asks the server for Today again.
  function reload() {
    getToday().then(setDay).catch(() => setFailed(true))
  }

  function go(place: Place) {
    if (history && place !== 'history') setPastVersion((v) => v + 1) // meals may have been edited there
    const date = viewing !== null && viewing < todayDate ? viewing : undefined
    setScanning(place === 'scan' ? { date } : null)
    setHistory(place === 'history')
    setSettings(place === 'settings')
    setAdding(place === 'manual' ? { date } : null)
    setOpenDate(undefined)
    setEditingId(null)
    setWorkoutBusy(false)
    setEditingMeal(false)
    setHistoryKey((k) => k + 1)
    if (place === 'today') reload()
  }
  // back from a screen: Today may have changed there
  function home() {
    setSettings(false)
    if (history) setPastVersion((v) => v + 1)
    setHistory(false)
    saved()
  }
  useBack(scanning !== null, () => setScanning(null))
  useBack(settings || history, home)
  useBack(formOpen && !settings && !history && !scanning, () => {
    setAdding(null)
    setEditingId(null)
  })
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

  // The week strip's circles come from the days with something logged; they follow Today.
  const loaded = day !== null
  useEffect(() => {
    if (!loaded) return
    const ctrl = new AbortController()
    getHistory(ctrl.signal).then(setPast).catch(() => undefined) // without them the circles are just empty
    return () => ctrl.abort()
  }, [loaded, pastVersion])

  // The saved meal is already counted by the server, so reload the day. One
  // added to an earlier day opens that day, or it would seem to be gone.
  function saved(date?: string) {
    setAdding(null)
    setScanning(null)
    reload()
    if (date) openDay(date)
  }
  function openDay(date: string) {
    setOpenDate(date)
    setHistory(true)
  }

  // When the server cannot be reached the session still works, so say that
  // instead of showing the login form.
  async function leave() {
    setStayed(false)
    try {
      await logOut()
      onLogOut()
    } catch {
      setStayed(true)
    }
  }
  if (scanning) {
    return (
      <Scan
        onSaved={saved}
        onCancel={() => setScanning(null)}
        todayDate={todayDate}
        date={scanning.date}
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
          onBack={home}
          onLogOut={() => void leave()}
          logOutFailed={stayed}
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
          onBack={home}
          onEditing={setEditingMeal}
          onOpenDay={setViewing}
        />
        {(wide || !editingMeal) && <Nav current={current} onGo={go} />}
      </>
    )
  }
  const totals = day?.totals ?? noMeals
  const meals = day?.meals ?? []
  const yesterday = new Date(Date.parse(todayDate) - 86_400_000).toISOString().slice(0, 10)
  return (
    <>
      <main className="shell day-page">
        <div className="day-side">
          <TodayHead date={formatDay(now, user.timezone)} onYesterday={() => openDay(yesterday)} onHistory={() => go('history')} />
          <WeekStrip week={weekOf(now, user.timezone)} past={past} today={todayDate} eaten={totals.kcal} target={targets.kcal} onOpen={openDay} />
          {/* without the day, "all left" and empty slots would be guesses */}
          {(day || !failed) && <DaySummary totals={totals} targets={targets} />}
          <WeightChip />
          {failed && (
            <p role="alert" className="alert">
              Today could not be loaded. Reload to try again.
            </p>
          )}
        </div>
        <div className="day-main">
          {editing ? (
            <EditMeal
              key={editing.id}
              meal={editing}
              // saving changes the totals, so Today loads again
              day={todayDate}
              today={todayDate}
              onSaved={(moved) => { setEditingId(null); saved(moved) }}
              onCancel={() => setEditingId(null)}
            />
          ) : adding ? (
            <DayForm title="Add meal">
              <AddMeal key={adding.slot ?? 'any'} slot={adding.slot} date={adding.date} today={todayDate} onSaved={saved} onCancel={() => setAdding(null)} />
            </DayForm>
          ) : (
            (day || !failed) && <MealCards meals={meals} timezone={user.timezone} loading={day === null} onAdd={(slot) => setAdding({ slot })} onEdit={setEditingId} />
          )}
        </div>
        <div className="day-rest">
          <Workouts workouts={day?.workouts ?? []} totalKcal={day?.workouts_kcal ?? 0} canAdd={day !== null} onChanged={reload} onBusy={setWorkoutBusy} />
          <footer className="account">
            <p>
              Logged in as <span>{user.email}</span>
            </p>
            <button type="button" className="button-text" onClick={() => void leave()}>
              Log out
            </button>
            {stayed && <StillLoggedIn />}
          </footer>
        </div>
      </main>
      {(wide || (!formOpen && !workoutBusy)) && <Nav current={current} onGo={go} />}
    </>
  )
}
