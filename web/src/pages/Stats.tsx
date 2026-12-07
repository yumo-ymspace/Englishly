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
  borderRadius: 10,
  border: '1px solid #e7e9ef',
  boxShadow: '0 4px 16px rgba(16, 24, 40, 0.08)',
  fontSize: 12,
  padding: '6px 10px',
}
const TOOLTIP_LABEL: CSSProperties = { color: '#667085', marginBottom: 2 }
const TOOLTIP_ITEM: CSSProperties = { color: '#101828' }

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
      <h1>统计</h1>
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
            <BarChart data={last30}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" fontSize={11} interval={4} />
              <YAxis fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL} itemStyle={TOOLTIP_ITEM} />
              <Bar dataKey="reviews" fill="#7ea3f7" name="复习" radius={[4, 4, 0, 0]} />
              <Bar dataKey="newLearnt" fill="#12a150" name="新学" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>正确率与学习时长（30 天）</h2>
        <div style={{ height: 200 }}>
          <ResponsiveContainer>
            <LineChart data={last30}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" fontSize={11} interval={4} />
              <YAxis yAxisId="a" fontSize={11} domain={[0, 100]} unit="%" />
              <YAxis yAxisId="m" fontSize={11} orientation="right" unit="分" />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL} itemStyle={TOOLTIP_ITEM} />
              <Line yAxisId="a" dataKey="accuracy" stroke="#2f6fed" name="正确率" connectNulls dot={false} />
              <Line yAxisId="m" dataKey="minutes" stroke="#b45309" name="分钟" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>未来 7 天待复习</h2>
        <div style={{ height: 180 }}>
          <ResponsiveContainer>
            <BarChart data={forecast.map((f) => ({ day: f.day.slice(5), due: f.due }))}>
              <XAxis dataKey="day" fontSize={11} />
              <YAxis fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL} itemStyle={TOOLTIP_ITEM} />
              <Bar dataKey="due" fill="#2f6fed" name="待复习" radius={[4, 4, 0, 0]} />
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
