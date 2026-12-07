import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, TIER_LABEL, type ListWord } from '../api'

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'learning', label: 'Learning' },
  { id: 'learnt', label: 'Learnt' },
  { id: 'relearning', label: 'Relearning' },
  { id: 'leech', label: 'Leeches' },
]

const PAGE = 100

export default function Words() {
  const [filter, setFilter] = useState('')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<{ total: number; words: ListWord[] } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = setTimeout(() => { setQuery(q); setOffset(0) }, 250)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) })
    if (filter) params.set('state', filter)
    if (query) params.set('q', query)
    let cancelled = false
    api<{ total: number; words: ListWord[] }>(`/words?${params}`)
      .then((r) => !cancelled && setData(r))
      .catch(() => !cancelled && setError('Could not load words.'))
    return () => { cancelled = true }
  }, [filter, query, offset])

  return (
    <div>
      <h1>Words</h1>
      <input type="search" placeholder="Search English or Chinese" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tabs">
        {FILTERS.map((f) => (
          <button key={f.id} className={`tab ${filter === f.id ? 'on' : ''}`} onClick={() => { setFilter(f.id); setOffset(0) }}>{f.label}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!data ? <p className="muted">Loading…</p> : (
        <div className="card">
          <p className="muted small">{data.total} words</p>
          <table>
            <thead><tr><th>Word</th><th>Meaning</th><th>Level</th><th>State</th><th>Next due</th></tr></thead>
            <tbody>
              {data.words.map((w) => (
                <tr key={w.id}>
                  <td><Link to={`/words/${w.id}`}>{w.headword}</Link>{w.isLeech && <span className="badge warn">leech</span>}</td>
                  <td className="meaning">{w.meaningZh.split('\n')[0]}</td>
                  <td className="muted small">{TIER_LABEL[w.tier]}</td>
                  <td>{w.learntAt && w.state === 'review' ? 'learnt' : w.state}</td>
                  <td className="muted small">{w.dueAt && w.state !== 'new' ? new Date(w.dueAt).toLocaleDateString() : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row spread" style={{ marginTop: '0.75rem' }}>
            <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
            <span className="muted small">{data.total === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE, data.total)}</span>
            <button disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Next</button>
          </div>
        </div>
      )}
    </div>
  )
}
