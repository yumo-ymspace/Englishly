import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type DailyStat, type Queue, type Summary } from '../api'
import { useAuth } from '../auth'

interface Forecast { days: { day: string; due: number }[] }

export default function Home() {
  const { user } = useAuth()
  const [queue, setQueue] = useState<Queue | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api<Queue>('/queue'), api<Summary>('/stats/summary'), api<Forecast>('/stats/forecast')])
      .then(([q, s, f]) => { setQueue(q); setSummary(s); setForecast(f) })
      .catch(() => setError('Could not load. Is the server running?'))
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!queue || !summary) return <p className="muted">Loading…</p>

  const total = queue.dueCount + queue.newCount
  const noProgress = summary.started === 0

  return (
    <div>
      <h1>Hello, {user?.displayName || user?.username}</h1>

      <div className="card">
        {total > 0 ? (
          <div className="row spread">
            <div>
              <h2>{queue.dueCount} to review · {queue.newCount} new</h2>
              <p className="muted small">Today's new words: {queue.newToday} of {queue.newLimit} already started.</p>
            </div>
            <Link className="btn primary big" to="/study">Start</Link>
          </div>
        ) : (
          <div>
            <h2>All done for now</h2>
            <p className="muted">Nothing is due. Come back later, or raise your daily new words in Settings.</p>
          </div>
        )}
        {noProgress && (
          <p className="small" style={{ marginTop: '0.75rem' }}>
            Already know many basic words? <Link to="/placement">Take the placement check</Link> to skip them.
          </p>
        )}
      </div>

      <div className="grid" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{summary.learnt}<span className="muted small"> / {summary.totalWords}</span></div><div className="label">Words learnt</div></div>
        <div className="stat"><div className="value">{summary.streak}</div><div className="label">Day streak</div></div>
        <div className="stat"><div className="value">{summary.retention == null ? '–' : `${Math.round(summary.retention * 100)}%`}</div><div className="label">Retention</div></div>
        <div className="stat"><div className="value">{summary.projectedFinish ? new Date(summary.projectedFinish).toLocaleDateString() : '–'}</div><div className="label">Projected finish</div></div>
      </div>

      {forecast && (
        <div className="card">
          <h2>Next 7 days</h2>
          <div className="row" style={{ gap: '1.25rem' }}>
            {forecast.days.map((d) => (
              <div key={d.day} style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700 }}>{d.due}</div>
                <div className="muted small">{d.day.slice(5)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export type { DailyStat }
