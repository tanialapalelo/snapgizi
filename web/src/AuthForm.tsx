import { useState, type FormEvent } from 'react'
import { ApiError, logIn, signUp, type User } from './api'

type Props = { onDone: (user: User) => void }

// One form for both: "Log in" or "Sign up" (sign-up works only for invited emails).
export function AuthForm({ onDone }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onDone(await (mode === 'login' ? logIn(email, password) : signUp(email, password)))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The server is not reachable.')
      setBusy(false)
    }
  }

  const isLogin = mode === 'login'
  return (
    <main className="shell">
      <h1>Snapgizi</h1>
      <p className="lede">{isLogin ? 'Log in to your account.' : 'Sign up with your invited email.'}</p>
      <form onSubmit={submit} className="form">
        <label>
          Email
          <input type="email" value={email} autoComplete="email" required onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            minLength={isLogin ? undefined : 8}
            required
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          {isLogin ? 'Log in' : 'Sign up'}
        </button>
      </form>
      <button type="button" className="link" onClick={() => setMode(isLogin ? 'signup' : 'login')}>
        {isLogin ? 'Have an invite? Sign up' : 'Already have an account? Log in'}
      </button>
    </main>
  )
}
