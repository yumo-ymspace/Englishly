import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { api, type Forecast, type Queue, type Summary } from '../api'
import { useAuth } from '../auth-context'
import { HomeSkeleton } from '../components/Loading'

export default function Home(): ReactElement {
  const { user } = useAuth()
  const [queue, setQueue] = useState<Queue | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api<Queue>('/queue'), api<Summary>('/stats/summary'), api<Forecast>('/stats/forecast')])
      .then(([q, s, f]) => { setQueue(q); setSummary(s); setForecast(f) })
      .catch(() => setError('加载失败，请确认服务器是否在运行。'))
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!queue || !summary) return <HomeSkeleton />

  const total = queue.dueCount + queue.newCount
  const noProgress = summary.started === 0
  const forecastMax = Math.max(1, ...(forecast?.days ?? []).map((d) => d.due))

  return (
    <div>
      <h1>你好，{user?.displayName || user?.username}</h1>

      <div className="card">
        {total > 0 ? (
          <div className="row spread">
            <div>
              <h2>待复习 {queue.dueCount} 个 · 新词 {queue.newCount} 个</h2>
              <p className="muted small">今日新词：已开始 {queue.newToday} / {queue.newLimit} 个。</p>
            </div>
            <Link className="btn primary big" to="/study">开始学习</Link>
          </div>
        ) : (
          <div>
            <h2>暂时学完了</h2>
            <p className="muted">目前没有待复习的单词。可以稍后再来，或到设置里调高每日新词数量。</p>
          </div>
        )}
        {noProgress && (
          <p className="small" style={{ marginTop: '0.75rem' }}>
已经认识很多基础单词？<Link to="/placement">做一次水平测试</Link>，把它们标记为已掌握。
          </p>
        )}
      </div>

      <div className="grid" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{summary.learnt}<span className="muted small"> / {summary.totalWords}</span></div><div className="label">已学单词</div></div>
        <div className="stat"><div className="value">{summary.streak}</div><div className="label">连续学习天数</div></div>
        <div className="stat"><div className="value">{summary.retention == null ? '–' : `${Math.round(summary.retention * 100)}%`}</div><div className="label">记忆保持率</div></div>
        <div className="stat"><div className="value">{summary.projectedFinish ? new Date(summary.projectedFinish).toLocaleDateString('zh-CN') : '–'}</div><div className="label">预计完成</div></div>
      </div>

      {forecast && (
        <div className="card">
          <h2>未来 7 天</h2>
          <div className="forecast">
            {forecast.days.map((d) => (
              <div className="forecast-day" key={d.day}>
                <div className="forecast-value">{d.due}</div>
                <div className="forecast-bar">
                  <span style={{ height: `${Math.max(6, (d.due / forecastMax) * 100)}%` }} />
                </div>
                <div className="muted small">{d.day.slice(5)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
