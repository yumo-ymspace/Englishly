import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { api, tierLabel, type WordList } from '../api'
import { LoadingBar, WordsSkeleton } from '../components/Loading'

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'learning', label: 'Learning' },
  { id: 'learnt', label: 'Learnt' },
  { id: 'relearning', label: 'Relearning' },
  { id: 'leech', label: 'Leeches' },
]

const PAGE = 100

export default function Words(): ReactElement {
  const [filter, setFilter] = useState('')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<WordList | null>(null)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = setTimeout(() => {
      if (q !== query) {
        setQuery(q)
        setOffset(0)
        setFetching(true)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q, query])

  useEffect(() => {
    const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) })
    if (filter) params.set('state', filter)
    if (query) params.set('q', query)
    let cancelled = false
    api<WordList>(`/words?${params}`)
      .then((r) => {
        if (cancelled) return
        setData(r)
        setError('')
      })
      .catch(() => {
        if (!cancelled) setError('Could not load words.')
      })
      .finally(() => {
        if (!cancelled) setFetching(false)
      })
    return () => { cancelled = true }
  }, [filter, query, offset])

  function changeFilter(id: string): void {
    if (id === filter) return
    setFilter(id)
    setOffset(0)
    setFetching(true)
  }

  function changePage(nextOffset: number): void {
    setOffset(Math.max(0, nextOffset))
    setFetching(true)
  }

  return (
    <div>
      <h1>Words</h1>
      <input type="search" placeholder="Search English or Chinese" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tabs">
        {FILTERS.map((f) => (
          <button key={f.id} className={`tab ${filter === f.id ? 'on' : ''}`} onClick={() => changeFilter(f.id)}>{f.label}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!data ? (!error && <WordsSkeleton />) : (
        <>
          {fetching && <LoadingBar label="Updating words" />}
          <div className={`card ${fetching ? 'loading-dim' : ''}`} aria-busy={fetching}>
            <p className="muted small">{data.total} words</p>
            <table>
              <thead><tr><th>Word</th><th>Meaning</th><th>Level</th><th>State</th><th>Next due</th></tr></thead>
              <tbody>
                {data.words.length === 0 && (
                  <tr><td colSpan={5} className="muted">No words match your filters.</td></tr>
                )}
                {data.words.map((w) => (
                  <tr key={w.id}>
                    <td><Link to={`/words/${w.id}`}>{w.headword}</Link>{w.isLeech && <span className="badge warn">leech</span>}</td>
                    <td className="meaning">{w.meaningZh.split('\n')[0]}</td>
                    <td className="muted small">{tierLabel(w.tier)}</td>
                    <td>{w.learntAt && w.state === 'review' ? 'learnt' : w.state}</td>
                    <td className="muted small">{w.dueAt && w.state !== 'new' ? new Date(w.dueAt).toLocaleDateString() : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row spread" style={{ marginTop: '0.75rem' }}>
              <button disabled={offset === 0} onClick={() => changePage(offset - PAGE)}>Previous</button>
              <span className="muted small">{data.total === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE, data.total)}</span>
              <button disabled={offset + PAGE >= data.total} onClick={() => changePage(offset + PAGE)}>Next</button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
