import { useState, type FormEvent, type ReactElement } from 'react'
import { api, ApiError, type UserResponse } from '../api'
import { useAuth } from '../auth-context'
import { Spinner } from '../components/Loading'

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Wrong username or password.',
  username_taken: 'That username is already taken.',
  invalid_body: 'Username: 3-32 letters, digits, _ . - only. Password: at least 6 characters.',
}

export default function Login(): ReactElement {
  const { setUser } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = mode === 'login' ? { username, password } : { username, password, displayName: displayName || undefined }
      const r = await api<UserResponse>(`/auth/${mode}`, { method: 'POST', body })
      setUser(r.user)
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'network'
      setError(err instanceof ApiError && err.status === 429 ? 'Too many attempts. Wait a minute.' : (MESSAGES[code] ?? 'Something went wrong. Is the server running?'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <h1>Englishly</h1>
      <p className="muted">Learn the senior high school vocabulary, one short session a day.</p>
      <form className="card" onSubmit={submit}>
        <div className="field">
          <label htmlFor="u">Username</label>
          <input id="u" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="p">Password</label>
          <input id="p" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {mode === 'register' && (
          <div className="field">
            <label htmlFor="d">Display name (optional)</label>
            <input id="d" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary big" type="submit" disabled={busy} aria-busy={busy}>
          {busy
            ? <Spinner size={16} label={mode === 'login' ? 'Logging in…' : 'Creating account…'} />
            : mode === 'login' ? 'Log in' : 'Create account'}
        </button>
        <p className="small muted" style={{ marginTop: '1rem' }}>
          {mode === 'login' ? 'No account? ' : 'Have an account? '}
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? 'Register' : 'Log in'}
          </button>
        </p>
        {mode === 'register' && <p className="small muted">There is no email recovery. If you forget your password, ask the administrator to reset it.</p>}
      </form>
    </div>
  )
}
