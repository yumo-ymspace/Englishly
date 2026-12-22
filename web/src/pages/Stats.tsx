import { useEffect, useMemo, useState, type CSSProperties, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  api,
  type DailyStat,
  type DailyStatsResponse,
  type Forecast,
  type HardestWordsResponse,
  type Summary,
  type ThemeStat,
  type ThemesResponse,
} from '../api'
import { StatsSkeleton } from '../components/Loading'

function dayList(n: number): string[] {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
  return Array.from({ length: n }, (_, i) => fmt.format(new Date(Date.now() - (n - 1 - i) * 86_400_000)))
}

const TOOLTIP_STYLE: CSSProperties = {
  borderRadius: 12,
  border: '1px solid #e7e2f5',
  background: 'rgba(255, 255, 255, 0.96)',
  boxShadow: '0 10px 28px rgba(53, 38, 112, 0.12)',
  fontSize: 12,
  padding: '8px 12px',
}
const TOOLTIP_LABEL: CSSProperties = { color: '#716c8f', marginBottom: 2, fontWeight: 500 }
const TOOLTIP_ITEM: CSSProperties = { color: '#242046' }

const CHART = {
  grid: '#ebe6f7',
  axis: '#7b7598',
  violet: '#6553e1',
  amber: '#c98732',
} as const
const AXIS_TICK = { fill: CHART.axis, fontSize: 11 } as const

export default function Stats(): ReactElement {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [daily, setDaily] = useState<DailyStat[]>([])
  const [forecast, setForecast] = useState<Forecast['days']>([])
  const [hardest, setHardest] = useState<HardestWordsResponse['words']>([])
  const [themes, setThemes] = useState<ThemeStat[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      api<Summary>('/stats/summary'),
      api<DailyStatsResponse>('/stats/daily'),
      api<Forecast>('/stats/forecast'),
      api<HardestWordsResponse>('/stats/hardest'),
      api<ThemesResponse>('/stats/themes'),
    ])
      .then(([s, d, f, h, t]) => { setSummary(s); setDaily(d.days); setForecast(f.days); setHardest(h.words); setThemes(t.themes) })
      .catch(() => setError('无法加载统计数据。'))
  }, [])

  const heat = useMemo(() => {
    const map = new Map(daily.map((d) => [d.day, d.reviews]))
    return dayList(182).map((day) => ({ day, n: map.get(day) ?? 0 }))
  }, [daily])

  const last30 = useMemo(() => {
    const map = new Map(daily.map((d) => [d.day, d]))
    return dayList(30).map((day) => {
      const entry = map.get(day)
      return {
        day: day.slice(5),
        reviews: entry?.reviews ?? 0,
        newLearnt: entry?.newLearnt ?? 0,
        accuracy: entry?.accuracy == null ? null : Math.round(entry.accuracy * 100),
        minutes: entry?.minutes ?? 0,
      }
    })
  }, [daily])

  if (error) return <p className="error">{error}</p>
  if (!summary) return <StatsSkeleton />

  return (
    <div>
      <div className="page-title">
        <h1>统计</h1>
        <p className="page-lead">看看你的学习节奏、记忆保持率和接下来几天的复习安排。</p>
      </div>
      <div className="grid grid-6" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{summary.learnt}<span className="muted small"> / {summary.totalWords}</span></div><div className="label">已学单词</div></div>
        <div className="stat"><div className="value">{summary.avgAttemptsToLearn == null ? '–' : summary.avgAttemptsToLearn.toFixed(1)}</div><div className="label">平均学会尝试次数</div></div>
        <div className="stat"><div className="value">{summary.retention == null ? '–' : `${Math.round(summary.retention * 100)}%`}</div><div className="label">记忆保持率</div></div>
        <div className="stat"><div className="value">{summary.streak}</div><div className="label">连续学习天数</div></div>
        <div className="stat"><div className="value">{summary.leeches}</div><div className="label">易错词</div></div>
        <div className="stat"><div className="value">{summary.projectedFinish ? new Date(summary.projectedFinish).toLocaleDateString('zh-CN') : '–'}</div><div className="label">预计完成（每天 {summary.pacePerDay.toFixed(1)} 个）</div></div>
      </div>

      <div className="card">
        <h2>学习活动（最近 26 周）</h2>
        <div className="heatmap" aria-label="复习活动热力图">
          {heat.map((h) => <i key={h.day} className={h.n === 0 ? '' : h.n < 20 ? 'l1' : h.n < 50 ? 'l2' : 'l3'} title={`${h.day}：${h.n} 次复习`} />)}
        </div>
        <div className="heatmap-legend" aria-hidden="true">
          <span>少</span>
          <i />
          <i className="l1" />
          <i className="l2" />
          <i className="l3" />
          <span>多</span>
        </div>
      </div>

      <div className="card">
        <h2>每日复习与新学单词（30 天）</h2>
        <div style={{ height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={last30} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="reviewsGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8a7af3" />
                  <stop offset="100%" stopColor="#d3caff" />
                </linearGradient>
                <linearGradient id="newGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#44b795" />
                  <stop offset="100%" stopColor="#b9efdf" />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={4} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL} itemStyle={TOOLTIP_ITEM} cursor={{ fill: 'rgba(101, 83, 225, 0.05)' }} />
              <Bar dataKey="reviews" fill="url(#reviewsGradient)" name="复习" radius={[6, 6, 0, 0]} animationDuration={600} />
              <Bar dataKey="newLearnt" fill="url(#newGradient)" name="新学" radius={[6, 6, 0, 0]} animationDuration={600} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>正确率与学习时长（30 天）</h2>
        <div style={{ height: 200 }}>
          <ResponsiveContainer>
            <LineChart data={last30} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={4} />
              <YAxis yAxisId="a" tick={AXIS_TICK} tickLine={false} axisLine={false} domain={[0, 100]} unit="%" />
              <YAxis yAxisId="m" orientation="right" tick={AXIS_TICK} tickLine={false} axisLine={false} unit="分" />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL} itemStyle={TOOLTIP_ITEM} cursor={{ stroke: '#d9d1f0', strokeWidth: 1 }} />
              <Line yAxisId="a" dataKey="accuracy" stroke={CHART.violet} strokeWidth={2.5} name="正确率" connectNulls dot={false} animationDuration={600} />
              <Line yAxisId="m" dataKey="minutes" stroke={CHART.amber} strokeWidth={2.5} name="分钟" dot={false} animationDuration={600} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>未来 7 天待复习</h2>
        <div style={{ height: 180 }}>
          <ResponsiveContainer>
            <BarChart data={forecast.map((f) => ({ day: f.day.slice(5), due: f.due }))} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="dueGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7e8ff5" />
                  <stop offset="100%" stopColor="#d3caff" />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={false} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL} itemStyle={TOOLTIP_ITEM} cursor={{ fill: 'rgba(101, 83, 225, 0.05)' }} />
              <Bar dataKey="due" fill="url(#dueGradient)" name="待复习" radius={[6, 6, 0, 0]} animationDuration={600} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>各主题正确率</h2>
        {themes.length === 0 ? <p className="muted">还没有复习记录。</p> : (
          <table>
            <thead><tr><th>主题</th><th>复习次数</th><th>正确率</th></tr></thead>
            <tbody>
              {[...themes].sort((a, b) => (a.accuracy ?? 1) - (b.accuracy ?? 1)).map((t) => (
                <tr key={t.theme}><td>{t.theme}</td><td>{t.attempts}</td><td>{t.accuracy == null ? '–' : `${Math.round(t.accuracy * 100)}%`}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>最难的单词</h2>
        {hardest.length === 0 ? <p className="muted">还没有错题。</p> : (
          <table>
            <thead><tr><th>单词</th><th>释义</th><th>错误 / 尝试</th><th>平均用时</th></tr></thead>
            <tbody>
              {hardest.map((h) => (
                <tr key={h.id}>
                  <td><Link to={`/words/${h.id}`}>{h.headword}</Link></td>
                  <td className="meaning">{h.meaningZh.split('\n')[0]}</td>
                  <td>{h.wrong} / {h.attempts}</td>
                  <td>{h.avgMs == null ? '–' : `${(h.avgMs / 1000).toFixed(1)} 秒`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
