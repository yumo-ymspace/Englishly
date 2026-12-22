import { useState, type FormEvent, type ReactElement } from 'react'
import { api, ApiError, type UserResponse } from '../api'
import { useAuth } from '../auth-context'
import { Spinner } from '../components/Loading'

const MESSAGES: Record<string, string> = {
  invalid_credentials: '用户名或密码错误。',
  username_taken: '该用户名已被占用。',
  invalid_body: '用户名：3–32 个字母、数字或 _ . -；密码至少 6 个字符。',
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
      setError(err instanceof ApiError && err.status === 429 ? '尝试次数过多，请等一分钟再试。' : (MESSAGES[code] ?? '出了点问题，请确认服务器是否在运行。'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <div className="login-hero">
        <span className="brand-mark login-logo" aria-hidden="true">E</span>
        <h1>Englishly</h1>
        <p className="login-lead">每天一小节，轻松掌握高中英语词汇。</p>
      </div>
      <form className="card login-card" onSubmit={submit}>
        <div className="field">
          <label htmlFor="u">用户名</label>
          <input id="u" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="p">密码</label>
          <input id="p" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {mode === 'register' && (
          <div className="field">
            <label htmlFor="d">显示名称（可选）</label>
            <input id="d" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary big" type="submit" disabled={busy} aria-busy={busy}>
          {busy
            ? <Spinner size={16} label={mode === 'login' ? '登录中…' : '注册中…'} />
            : mode === 'login' ? '登录' : '注册'}
        </button>
        <p className="small muted" style={{ marginTop: '1rem' }}>
          {mode === 'login' ? '还没有账号？' : '已有账号？'}
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? '注册' : '登录'}
          </button>
        </p>
        {mode === 'register' && <p className="small muted">系统不支持邮箱找回密码。如果忘记密码，请联系管理员重置。</p>}
      </form>
      <p className="login-foot">FSRS 记忆曲线 · 高中课标词汇</p>
    </div>
  )
}
