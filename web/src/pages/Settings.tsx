import { useEffect, useState, type FormEvent, type ReactElement } from 'react'
import { api, ApiError, type UserResponse } from '../api'
import { useAuth } from '../auth-context'
import { Spinner } from '../components/Loading'
import {
  canSpeak, loadVoices, pickVoice, rankVoices, readSettings, speak, subscribeVoices, writeSettings,
  MAX_RATE, MIN_RATE, type SpeechSettings,
} from '../lib/speech'

const PREVIEW_WORD = 'abandon'

export default function Settings(): ReactElement {
  const { user, setUser, logout } = useAuth()
  const [limit, setLimit] = useState(String(user?.dailyNewLimit ?? 10))
  const [displayName, setDisplayName] = useState(user?.displayName ?? '')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voicesChecked, setVoicesChecked] = useState(false)
  const [speech, setSpeech] = useState<SpeechSettings>(() => readSettings())

  useEffect(() => {
    if (!canSpeak()) return
    let cancelled = false
    const apply = (list: SpeechSynthesisVoice[]): void => {
      if (cancelled) return
      setVoices(rankVoices(list, readSettings().voiceURI))
      // loadVoices resolves (possibly empty) once it stops waiting, so an
      // empty result here is a settled "no system English voice", not loading.
      setVoicesChecked(true)
    }
    void loadVoices().then(apply)
    // Mobile engines often report voices only after the first utterance, well
    // past loadVoices()'s own wait, so refresh whenever a fresh list arrives.
    const unsubscribe = subscribeVoices(apply)
    return () => { cancelled = true; unsubscribe() }
  }, [])

  function updateSpeech(next: SpeechSettings): void {
    setSpeech(next)
    writeSettings(next)
  }

  function preview(): void {
    writeSettings(speech)
    speak(PREVIEW_WORD)
  }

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
      <div className="settings-grid">
        <form className="card stack" onSubmit={save}>
          <h2>学习与账户</h2>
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
          {msg && <p className="notice small">{msg}</p>}
          <div className="row">
            <button className="primary" type="submit" disabled={busy} aria-busy={busy}>
              {busy ? <Spinner size={14} label="保存中…" /> : '保存'}
            </button>
            <button type="button" onClick={() => void signOut()} disabled={signingOut} aria-busy={signingOut}>
              {signingOut ? <Spinner size={14} label="退出中…" /> : '退出登录'}
            </button>
          </div>
        </form>

        <div className="card stack">
            <h2>发音</h2>
            <div className="field">
              <label htmlFor="voice">朗读声音</label>
              {canSpeak() ? (
                <>
                  <select
                    id="voice"
                    value={speech.voiceURI ?? ''}
                    onChange={(e) => updateSpeech({ ...speech, voiceURI: e.target.value || null })}
                  >
                    <option value="">自动选择（推荐）</option>
                    {voices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </select>
                  <p className="small muted">
                    {voices.length > 0
                      ? `找到 ${voices.length} 个英语声音。自动选择优先使用本机声音；带 Natural 或 Neural 的通常最自然。`
                      : voicesChecked
                        ? '系统里没有可用的英语声音，朗读将使用服务器语音。'
                        : '正在读取系统里的语音包…'}
                  </p>
                </>
              ) : (
                <p className="small muted">
                  此浏览器不支持系统语音（如微信内置浏览器），朗读将使用服务器语音。
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor="rate">语速：{speech.rate.toFixed(2)}×</label>
              <input
                id="rate"
                type="range"
                min={MIN_RATE}
                max={MAX_RATE}
                step={0.05}
                value={speech.rate}
                onChange={(e) => updateSpeech({ ...speech, rate: Number(e.target.value) })}
              />
            </div>
            <div className="row">
              <button type="button" onClick={preview} aria-label="试听当前发音">🔊 试听</button>
              <span className="muted small">当前：{pickVoice(voices, speech.voiceURI)?.name ?? '服务器语音'}</span>
            </div>
        </div>
      </div>
    </div>
  )
}
