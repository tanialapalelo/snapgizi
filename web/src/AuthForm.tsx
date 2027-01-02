import { useState, type FormEvent } from 'react'
import { ApiError, logIn, signUp, type User } from './api'
import loginMeal from './login-meal.jpg'
import { Mark } from './Nav'

type Props = { /** why the form is shown, when it was not asked for */ notice?: string; onDone: (user: User) => void }

// One form for both: "Log in" or "Sign up" (sign-up works only for invited emails).
export function AuthForm({ notice, onDone }: Props) {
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
      setError(err instanceof ApiError ? err.message : 'The server is not reachable')
      setBusy(false)
    }
  }

  const isLogin = mode === 'login'
  return (
    <main className="shell shell-tall">
      <div className="welcome">
        <div className="welcome-photo">
          <img src={loginMeal} alt="" />
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />
        </div>
        <Mark />
        <h1>Snap your plate, see the calories</h1>
        <p className="lede">Calories and protein for Indonesian food, from one photo</p>
        {!isLogin && <p className="lede">Sign-up is by invite. Use the email that was invited.</p>}
      </div>
      <form onSubmit={submit} className="form">
        {notice && !error && (
          <p role="status" className="status">
            {notice}
          </p>
        )}
        <label className="field">
          Email
          <input type="email" value={email} autoComplete="email" required onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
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
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button-primary" disabled={busy}>
          {isLogin ? 'Log in' : 'Sign up'}
        </button>
      </form>
      <div className="center">
        <button type="button" className="button-text" onClick={() => setMode(isLogin ? 'signup' : 'login')}>
          {isLogin ? 'Have an invite? Sign up' : 'Already have an account? Log in'}
        </button>
      </div>
    </main>
  )
}
