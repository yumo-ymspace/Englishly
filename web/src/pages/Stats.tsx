import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, type DailyStat, type Summary } from '../api'

interface Hardest { words: { id: number; headword: string; meaningZh: string; attempts: number; wrong: number; avgMs: number | null }[] }
interface Forecast { days: { day: string; due: number }[] }
interface Themes { themes: { theme: string; attempts: number; accuracy: number | null }[] }

function dayList(n: number): string[] {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
  return Array.from({ length: n }, (_, i) => fmt.format(new Date(Date.now() - (n - 1 - i) * 86_400_000)))
}

export default function Stats() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [daily, setDaily] = useState<DailyStat[]>([])
  const [forecast, setForecast] = useState<Forecast['days']>([])
  const [hardest, setHardest] = useState<Hardest['words']>([])
  const [themes, setThemes] = useState<Themes['themes']>([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      api<Summary>('/stats/summary'),
      api<{ days: DailyStat[] }>('/stats/daily'),
      api<Forecast>('/stats/forecast'),
      api<Hardest>('/stats/hardest'),
      api<Themes>('/stats/themes'),
    ])
      .then(([s, d, f, h, t]) => { setSummary(s); setDaily(d.days); setForecast(f.days); setHardest(h.words); setThemes(t.themes) })
      .catch(() => setError('Could not load stats.'))
  }, [])

  const heat = useMemo(() => {
    const map = new Map(daily.map((d) => [d.day, d.reviews]))
    return dayList(84).map((day) => ({ day, n: map.get(day) ?? 0 }))
  }, [daily])

  const last30 = useMemo(() => {
    const map = new Map(daily.map((d) => [d.day, d]))
    return dayList(30).map((day) => ({
      day: day.slice(5),
      reviews: map.get(day)?.reviews ?? 0,
      newLearnt: map.get(day)?.newLearnt ?? 0,
      accuracy: map.get(day)?.accuracy != null ? Math.round(map.get(day)!.accuracy! * 100) : null,
      minutes: map.get(day)?.minutes ?? 0,
    }))
  }, [daily])

  if (error) return <p className="error">{error}</p>
  if (!summary) return <p className="muted">Loading…</p>

  return (
    <div>
      <h1>Stats</h1>
      <div className="grid" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{summary.learnt}<span className="muted small"> / {summary.totalWords}</span></div><div className="label">Words learnt</div></div>
        <div className="stat"><div className="value">{summary.avgAttemptsToLearn == null ? '–' : summary.avgAttemptsToLearn.toFixed(1)}</div><div className="label">Avg attempts to learn</div></div>
        <div className="stat"><div className="value">{summary.retention == null ? '–' : `${Math.round(summary.retention * 100)}%`}</div><div className="label">Retention</div></div>
        <div className="stat"><div className="value">{summary.streak}</div><div className="label">Day streak</div></div>
        <div className="stat"><div className="value">{summary.leeches}</div><div className="label">Leeches</div></div>
        <div className="stat"><div className="value">{summary.projectedFinish ? new Date(summary.projectedFinish).toLocaleDateString() : '–'}</div><div className="label">Projected finish ({summary.pacePerDay.toFixed(1)}/day)</div></div>
      </div>

      <div className="card">
        <h2>Activity (last 12 weeks)</h2>
        <div className="heatmap" aria-label="Review activity heatmap">
          {heat.map((h) => <i key={h.day} className={h.n === 0 ? '' : h.n < 20 ? 'l1' : h.n < 50 ? 'l2' : 'l3'} title={`${h.day}: ${h.n} reviews`} />)}
        </div>
      </div>

      <div className="card">
        <h2>Reviews and new words per day (30 days)</h2>
        <div style={{ height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={last30}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" fontSize={11} interval={4} />
              <YAxis fontSize={11} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="reviews" fill="#7ea3f7" name="Reviews" />
              <Bar dataKey="newLearnt" fill="#16a34a" name="Newly learnt" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>Accuracy and minutes (30 days)</h2>
        <div style={{ height: 200 }}>
          <ResponsiveContainer>
            <LineChart data={last30}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" fontSize={11} interval={4} />
              <YAxis yAxisId="a" fontSize={11} domain={[0, 100]} unit="%" />
              <YAxis yAxisId="m" fontSize={11} orientation="right" unit="m" />
              <Tooltip />
              <Line yAxisId="a" dataKey="accuracy" stroke="#2f6fed" name="Accuracy %" connectNulls dot={false} />
              <Line yAxisId="m" dataKey="minutes" stroke="#b45309" name="Minutes" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>Reviews due in the next 7 days</h2>
        <div style={{ height: 180 }}>
          <ResponsiveContainer>
            <BarChart data={forecast.map((f) => ({ day: f.day.slice(5), due: f.due }))}>
              <XAxis dataKey="day" fontSize={11} />
              <YAxis fontSize={11} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="due" fill="#2f6fed" name="Due" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>Accuracy by theme</h2>
        {themes.length === 0 ? <p className="muted">No reviews yet.</p> : (
          <table>
            <thead><tr><th>Theme</th><th>Reviews</th><th>Accuracy</th></tr></thead>
            <tbody>
              {[...themes].sort((a, b) => (a.accuracy ?? 1) - (b.accuracy ?? 1)).map((t) => (
                <tr key={t.theme}><td>{t.theme}</td><td>{t.attempts}</td><td>{t.accuracy == null ? '–' : `${Math.round(t.accuracy * 100)}%`}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Hardest words</h2>
        {hardest.length === 0 ? <p className="muted">No mistakes yet.</p> : (
          <table>
            <thead><tr><th>Word</th><th>Meaning</th><th>Wrong / tries</th><th>Avg time</th></tr></thead>
            <tbody>
              {hardest.map((h) => (
                <tr key={h.id}>
                  <td><Link to={`/words/${h.id}`}>{h.headword}</Link></td>
                  <td className="meaning">{h.meaningZh.split('\n')[0]}</td>
                  <td>{h.wrong} / {h.attempts}</td>
                  <td>{h.avgMs == null ? '–' : `${(h.avgMs / 1000).toFixed(1)}s`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
