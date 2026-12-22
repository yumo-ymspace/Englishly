import { useEffect, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type PlacementWordsResponse, type PoolWord } from '../api'
import { PlacementSkeleton, Spinner } from '../components/Loading'
import { firstMeaning } from '../lib/text'

export default function Placement(): ReactElement {
  const nav = useNavigate()
  const [words, setWords] = useState<PoolWord[] | null>(null)
  const [known, setKnown] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api<PlacementWordsResponse>('/placement/words')
      .then((r) => { if (!cancelled) setWords(r.words) })
      .catch(() => { if (!cancelled) setError('无法加载单词。') })
    return () => { cancelled = true }
  }, [])

  function toggle(id: number): void {
    setKnown((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function submit(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await api('/placement', { method: 'POST', body: { knownWordIds: [...known] } })
      nav('/')
    } catch {
      setError('无法保存。')
    } finally {
      setBusy(false)
    }
  }

  if (!words) return error ? <p className="error">{error}</p> : <PlacementSkeleton />

  return (
    <div>
      <h1>水平测试</h1>
      <p className="page-lead">
        勾选你已经熟练掌握的单词。它们会被标记为已掌握，并在几周后重新出现供复习。
        不确定的单词请不要勾选或直接跳过，它们会按正常流程学习。
      </p>
      <div className="placement-list">
        {words.map((w) => (
          <label key={w.id}>
            <input type="checkbox" checked={known.has(w.id)} onChange={() => toggle(w.id)} />
            <span><strong>{w.headword}</strong><br /><span className="muted small">{firstMeaning(w.meaningZh)}</span></span>
          </label>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      <div className="row" style={{ marginTop: '1rem' }}>
        <button className="primary" onClick={() => void submit()} disabled={busy} aria-busy={busy}>
          {busy ? <Spinner size={16} label="保存中…" /> : `保存（已选 ${known.size} 个）`}
        </button>
        <Link to="/">跳过</Link>
      </div>
    </div>
  )
}
