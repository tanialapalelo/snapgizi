import { useEffect, useState } from 'react'
import { AuthForm } from './AuthForm'
import { NutrientBar } from './NutrientBar'
import { Onboarding } from './Onboarding'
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
      <h1>Today</h1>
      <p className="lede">Nothing logged yet</p>
      <section className="plate" aria-label="Today's totals">
        <NutrientBar nutrient="kcal" label="Calories" eaten={0} target={targets.kcal} unit="kcal" lead />
        <NutrientBar nutrient="protein" label="Protein" eaten={0} target={targets.protein_g} unit="g" />
        <NutrientBar nutrient="carbs" label="Carbs" eaten={0} target={targets.carbs_g} unit="g" />
        <NutrientBar nutrient="fat" label="Fat" eaten={0} target={targets.fat_g} unit="g" />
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
