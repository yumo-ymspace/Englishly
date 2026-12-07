import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type PoolWord } from '../api'
import { firstMeaning } from '../lib/text'

export default function Placement() {
  const nav = useNavigate()
  const [words, setWords] = useState<PoolWord[] | null>(null)
  const [known, setKnown] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api<{ words: PoolWord[] }>('/placement/words').then((r) => setWords(r.words)).catch(() => setError('Could not load words.'))
  }, [])

  function toggle(id: number) {
    setKnown((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function submit() {
    setBusy(true)
    try {
      await api('/placement', { method: 'POST', body: { knownWordIds: [...known] } })
      nav('/')
    } catch {
      setError('Could not save.')
      setBusy(false)
    }
  }

  if (!words) return <p className="muted">{error || 'Loading…'}</p>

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
        <button className="primary" onClick={submit} disabled={busy}>Save ({known.size} known)</button>
        <Link to="/">Skip</Link>
      </div>
    </div>
  )
}
