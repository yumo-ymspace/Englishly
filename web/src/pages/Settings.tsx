import { useState, type FormEvent, type ReactElement } from 'react'
import { api, ApiError, type UserResponse } from '../api'
import { useAuth } from '../auth-context'
import { Spinner } from '../components/Loading'

export default function Settings(): ReactElement {
  const { user, setUser, logout } = useAuth()
  const [limit, setLimit] = useState(String(user?.dailyNewLimit ?? 10))
  const [displayName, setDisplayName] = useState(user?.displayName ?? '')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault()
    setMsg('')
    setError('')
    const n = Number(limit)
    if (!Number.isInteger(n) || n < 0 || n > 100) {
      setError('Daily new words must be a whole number from 0 to 100.')
      return
    }
    if (password && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    setBusy(true)
    try {
      const r = await api<UserResponse>('/settings', {
        method: 'PATCH',
        body: { dailyNewLimit: n, displayName: displayName.trim() || null, ...(password ? { password } : {}) },
      })
      setUser(r.user)
      setPassword('')
      setMsg('Saved.')
    } catch (err) {
      setError(err instanceof ApiError ? 'Could not save those settings.' : 'Network error.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut(): Promise<void> {
    setSigningOut(true)
    await logout()
  }

  return (
    <div>
      <h1>Settings</h1>
      <form className="card stack" onSubmit={save} style={{ maxWidth: 420 }}>
        <div className="field">
          <label htmlFor="limit">New words per day</label>
          <input id="limit" type="number" min={0} max={100} value={limit} onChange={(e) => setLimit(e.target.value)} />
          <p className="small muted">10 per day takes about 310 days for all 3,100 words; 20 per day about 155. Set 0 to pause new words.</p>
        </div>
        <div className="field">
          <label htmlFor="dn">Display name</label>
          <input id="dn" type="text" maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pw">New password (leave blank to keep)</label>
          <input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="error">{error}</p>}
        {msg && <p style={{ color: 'var(--good)' }}>{msg}</p>}
        <div className="row">
          <button className="primary" type="submit" disabled={busy} aria-busy={busy}>
            {busy ? <Spinner size={14} label="Saving…" /> : 'Save'}
          </button>
          <button type="button" onClick={() => void signOut()} disabled={signingOut} aria-busy={signingOut}>
            {signingOut ? <Spinner size={14} label="Logging out…" /> : 'Log out'}
          </button>
        </div>
      </form>
    </div>
  )
}
