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
    let cancelled = false
    const fail = (): void => { if (!cancelled) setError('加载失败，请确认服务器是否在运行。') }
    // Each section paints as its own request lands instead of waiting for the slowest one.
    api<Queue>('/queue').then((q) => { if (!cancelled) setQueue(q) }).catch(fail)
    api<Summary>('/stats/summary').then((s) => { if (!cancelled) setSummary(s) }).catch(fail)
    api<Forecast>('/stats/forecast').then((f) => { if (!cancelled) setForecast(f) }).catch(fail)
    return () => { cancelled = true }
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!queue && !summary) return <HomeSkeleton />

  const total = queue ? queue.dueCount + queue.newCount : 0
  const noProgress = summary ? summary.started === 0 : false
  const forecastMax = Math.max(1, ...(forecast?.days ?? []).map((d) => d.due))

  return (
    <div>
      <div className="page-title">
        <h1>你好，{user?.displayName || user?.username}</h1>
        <p className="page-lead">今天也来积累一点英语吧。</p>
      </div>

      {queue && (
      <div className={`card hero-card${total > 0 ? '' : ' hero-card-done'}`}>
        {total > 0 ? (
          <div className="hero-layout">
            <div className="hero-copy">
              <span className="eyebrow">今日学习</span>
              <div className="hero-number">{total}<span className="hero-unit">个单词</span></div>
              <div className="hero-meta">
                <span className="meta-pill"><i className="dot dot-due" aria-hidden="true" />待复习 <b>{queue.dueCount}</b></span>
                <span className="meta-pill"><i className="dot dot-new" aria-hidden="true" />新词 <b>{queue.newCount}</b></span>
              </div>
              <p className="muted small">今日新词：已开始 {queue.newToday} / {queue.newLimit} 个。</p>
            </div>
            <Link className="btn primary big hero-cta" to="/study">开始学习</Link>
          </div>
        ) : (
          <div className="hero-done">
            <span className="eyebrow">今日完成</span>
            <h2>暂时学完了</h2>
            <p className="muted">目前没有待复习的单词。可以稍后再来，或到设置里调高每日新词数量。</p>
          </div>
        )}
        {noProgress && (
          <p className="small hero-note">
            已经认识很多基础单词？<Link to="/placement">做一次水平测试</Link>，把它们标记为已掌握。
          </p>
        )}
      </div>
      )}

      {summary && (
      <div className="grid" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{summary.learnt}<span className="muted small"> / {summary.totalWords}</span></div><div className="label">已学单词</div></div>
        <div className="stat"><div className="value">{summary.streak}</div><div className="label">连续学习天数</div></div>
        <div className="stat"><div className="value">{summary.retention == null ? '–' : `${Math.round(summary.retention * 100)}%`}</div><div className="label">记忆保持率</div></div>
        <div className="stat"><div className="value">{summary.projectedFinish ? new Date(summary.projectedFinish).toLocaleDateString('zh-CN') : '–'}</div><div className="label">预计完成</div></div>
      </div>
      )}

      {forecast && (
        <div className="card forecast-card">
          <div className="card-head">
            <h2>未来 7 天</h2>
            <span className="muted small">待复习数量</span>
          </div>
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
