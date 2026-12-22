import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { api, stateLabel, tierLabel, type WordList } from '../api'
import { LoadingBar, WordsSkeleton } from '../components/Loading'

const FILTERS = [
  { id: '', label: '全部' },
  { id: 'new', label: '新词' },
  { id: 'learning', label: '学习中' },
  { id: 'learnt', label: '已掌握' },
  { id: 'relearning', label: '重新学习' },
  { id: 'leech', label: '易错词' },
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
        if (!cancelled) setError('无法加载单词。')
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
      <h1>单词</h1>
      <div className="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input type="search" placeholder="搜索英文或中文" aria-label="搜索英文或中文" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="tabs">
        {FILTERS.map((f) => (
          <button key={f.id} className={`tab ${filter === f.id ? 'on' : ''}`} onClick={() => changeFilter(f.id)}>{f.label}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!data ? (!error && <WordsSkeleton />) : (
        <>
          {fetching && <LoadingBar label="正在更新单词" />}
          <div className={`card ${fetching ? 'loading-dim' : ''}`} aria-busy={fetching}>
            <p className="muted small">共 {data.total} 个单词</p>
            <table>
              <thead><tr><th>单词</th><th>释义</th><th>级别</th><th>状态</th><th>下次复习</th></tr></thead>
              <tbody>
                {data.words.length === 0 && (
                  <tr><td colSpan={5} className="muted">没有符合筛选条件的单词。</td></tr>
                )}
                {data.words.map((w) => {
                  const mastered = Boolean(w.learntAt && w.state === 'review')
                  const state = mastered ? 'learnt' : w.state
                  return (
                    <tr key={w.id}>
                      <td><Link to={`/words/${w.id}`}>{w.headword}</Link>{w.isLeech && <span className="badge warn">易错</span>}</td>
                      <td className="meaning">{w.meaningZh.split('\n')[0]}</td>
                      <td className="muted small">{tierLabel(w.tier)}</td>
                      <td><span className={`state-pill ${state}`}>{mastered ? '已掌握' : stateLabel(w.state)}</span></td>
                      <td className="muted small">{w.dueAt && w.state !== 'new' ? new Date(w.dueAt).toLocaleDateString('zh-CN') : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="row spread" style={{ marginTop: '0.75rem' }}>
              <button disabled={offset === 0} onClick={() => changePage(offset - PAGE)}>上一页</button>
              <span className="muted small">{data.total === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE, data.total)}</span>
              <button disabled={offset + PAGE >= data.total} onClick={() => changePage(offset + PAGE)}>下一页</button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
