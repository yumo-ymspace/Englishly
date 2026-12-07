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
      setError('每日新词数必须是 0 到 100 之间的整数。')
      return
    }
    if (password && password.length < 6) {
      setError('密码至少需要 6 个字符。')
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
      setMsg('已保存。')
    } catch (err) {
      setError(err instanceof ApiError ? '无法保存这些设置。' : '网络错误。')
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
      <h1>设置</h1>
      <form className="card stack" onSubmit={save} style={{ maxWidth: 420 }}>
        <div className="field">
          <label htmlFor="limit">每日新词数</label>
          <input id="limit" type="number" min={0} max={100} value={limit} onChange={(e) => setLimit(e.target.value)} />
          <p className="small muted">每天 10 个约需 310 天学完 3,100 个单词；每天 20 个约需 155 天。设为 0 可暂停新词。</p>
        </div>
        <div className="field">
          <label htmlFor="dn">显示名称</label>
          <input id="dn" type="text" maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pw">新密码（留空则不修改）</label>
          <input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="error">{error}</p>}
        {msg && <p style={{ color: 'var(--good)' }}>{msg}</p>}
        <div className="row">
          <button className="primary" type="submit" disabled={busy} aria-busy={busy}>
            {busy ? <Spinner size={14} label="保存中…" /> : '保存'}
          </button>
          <button type="button" onClick={() => void signOut()} disabled={signingOut} aria-busy={signingOut}>
            {signingOut ? <Spinner size={14} label="退出中…" /> : '退出登录'}
          </button>
        </div>
      </form>
    </div>
  )
}
