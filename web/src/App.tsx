import { useEffect, useState } from 'react'
import { AuthForm } from './AuthForm'
import { getMe, logOut, type User } from './api'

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
        <p role="status">Loading…</p>
      </main>
    )
  }
  if (state.kind === 'error') {
    return (
      <main className="shell">
        <p role="status">The server is not reachable.</p>
      </main>
    )
  }
  if (state.kind === 'out') {
    return <AuthForm onDone={(user) => setState({ kind: 'in', user })} />
  }
  return <Today user={state.user} onLogOut={() => setState({ kind: 'out' })} />
}

// The empty Today page: meals arrive with later tickets.
function Today({ user, onLogOut }: { user: User; onLogOut: () => void }) {
  async function leave() {
    await logOut().catch(() => undefined)
    onLogOut()
  }
  return (
    <main className="shell">
      <h1>Today</h1>
      <p className="lede">Nothing logged yet.</p>
      <p className="status">{user.email}</p>
      <button type="button" onClick={() => void leave()}>
        Log out
      </button>
    </main>
  )
}
