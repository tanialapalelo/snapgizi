import { useEffect, useState } from 'react'
import { getHealth, type Health } from './api'

type State = { kind: 'loading' } | { kind: 'ready'; health: Health } | { kind: 'error' }

// Placeholder home screen until ticket 01 adds accounts and the Today page.
export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    const ctrl = new AbortController()
    getHealth(ctrl.signal)
      .then((health) => setState({ kind: 'ready', health }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setState({ kind: 'error' })
      })
    return () => ctrl.abort()
  }, [])

  return (
    <main className="shell">
      <h1>Snapgizi</h1>
      <p className="lede">Snap a meal, see your calories and protein.</p>
      <p className="status" role="status">
        {state.kind === 'loading' && 'Checking the server…'}
        {state.kind === 'error' && 'The server is not reachable.'}
        {state.kind === 'ready' &&
          (state.health.status === 'ok' ? 'Server is up.' : 'Server is up, database is down.')}
      </p>
    </main>
  )
}
