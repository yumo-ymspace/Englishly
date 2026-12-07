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
      .catch(() => { if (!cancelled) setError('Could not load words.') })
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
      setError('Could not save.')
    } finally {
      setBusy(false)
    }
  }

  if (!words) return error ? <p className="error">{error}</p> : <PlacementSkeleton />

  return (
    <div>
      <h1>Placement check</h1>
      <p className="muted">
        Tick the words you already know well. They are marked as learnt and will come back for review in a few weeks.
        Untick or skip any you are unsure about; they will be taught normally.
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
          {busy ? <Spinner size={16} label="Saving…" /> : `Save (${known.size} known)`}
        </button>
        <Link to="/">Skip</Link>
      </div>
    </div>
  )
}
