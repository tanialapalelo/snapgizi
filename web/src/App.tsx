import { useEffect, useState } from 'react'
import { AuthForm } from './AuthForm'
import { formatDay } from './day'
import { KcalRing } from './KcalRing'
import { MacroCard } from './MacroCard'
import { Onboarding } from './Onboarding'
import { PlateArt } from './PlateArt'
import { getMe, logOut, type Targets, type User } from './api'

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
  return <Today user={user} targets={user.targets} onLogOut={() => setState({ kind: 'out' })} />
}

// Today shows nothing eaten yet: meals arrive with later tickets.
function Today({ user, targets, onLogOut }: { user: User; targets: Targets; onLogOut: () => void }) {
  async function leave() {
    await logOut().catch(() => undefined)
    onLogOut()
  }
  return (
    <main className="shell">
      <header className="page-head">
        <p className="eyebrow">{formatDay(new Date(), user.timezone)}</p>
        <h1>Today</h1>
      </header>
      <KcalRing eaten={0} target={targets.kcal} />
      <div className="macros">
        <MacroCard macro="protein" label="Protein" eaten={0} target={targets.protein_g} />
        <MacroCard macro="carbs" label="Carbs" eaten={0} target={targets.carbs_g} />
        <MacroCard macro="fat" label="Fat" eaten={0} target={targets.fat_g} />
      </div>
      <section aria-labelledby="meals-title">
        <div className="section-head">
          <h2 id="meals-title">Meals</h2>
        </div>
        <p className="empty">
          <PlateArt />
          Nothing logged yet
        </p>
      </section>
      <footer className="account">
        <p>
          Logged in as <span>{user.email}</span>
        </p>
        <button type="button" className="button-text" onClick={() => void leave()}>
          Log out
        </button>
      </footer>
    </main>
  )
}
