import { useEffect, useState, type ReactElement } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, questionTypeLabel, stateLabel, tierLabel, type WordDetailResponse } from '../api'
import { WordDetailSkeleton } from '../components/Loading'
import { hasSpeech, speak } from '../lib/speech'

export default function WordDetail(): ReactElement {
  const { id } = useParams()
  return <WordDetailView key={id ?? 'missing'} id={id} />
}

function WordDetailView({ id }: { id: string | undefined }): ReactElement {
  const [d, setD] = useState<WordDetailResponse | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api<WordDetailResponse>(`/words/${id}`)
      .then((r) => { if (!cancelled) setD(r) })
      .catch(() => { if (!cancelled) setError('无法加载这个单词。') })
    return () => { cancelled = true }
  }, [id])

  if (error) return <p className="error">{error}</p>
  if (!d) return <WordDetailSkeleton />
  const { word, progress: p } = d

  return (
    <div>
      <p className="back-link"><Link to="/words">← 单词</Link></p>
      <div className="card word-hero">
        <h1 className="word-title">
          {word.headword} {hasSpeech() && <button className="link speak-btn" onClick={() => speak(word.headword)} aria-label="朗读">🔊</button>}
        </h1>
        <p className="muted word-meta">{word.ipa} {word.pos ? `· ${word.pos}.` : ''} · {tierLabel(word.tier)}</p>
        <p className="meaning word-meaning">{word.meaningZh}</p>
        {word.exampleEn && (
          <div className="word-example">
            <p>{word.exampleEn}</p>
            <p className="muted">{word.exampleZh}</p>
          </div>
        )}
      </div>

      <div className="grid grid-6" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{p ? stateLabel(p.state) : '新词'}</div><div className="label">状态</div></div>
        <div className="stat"><div className="value">{p?.dueAt && p.state !== 'new' ? new Date(p.dueAt).toLocaleDateString('zh-CN') : '–'}</div><div className="label">下次复习</div></div>
        <div className="stat"><div className="value">{p?.attemptsToLearn ?? '–'}</div><div className="label">学会所需尝试</div></div>
        <div className="stat"><div className="value">{d.daysToLearn ?? '–'}</div><div className="label">学会用时（天）</div></div>
        <div className="stat"><div className="value">{p?.lapses ?? 0}</div><div className="label">遗忘次数</div></div>
        <div className="stat"><div className="value">{d.avgResponseMs == null ? '–' : `${(d.avgResponseMs / 1000).toFixed(1)} 秒`}</div><div className="label">平均反应时间</div></div>
      </div>

      <div className="card">
        <h2>复习记录</h2>
        {d.history.length === 0 ? <p className="muted">还没有复习记录。</p> : (
          <table>
            <thead><tr><th>时间</th><th>题型</th><th>结果</th><th>用时</th></tr></thead>
            <tbody>
              {d.history.map((h, i) => (
                <tr key={`${h.reviewedAt}-${i}`}>
                  <td>{new Date(h.reviewedAt).toLocaleString('zh-CN')}</td>
                  <td>{questionTypeLabel(h.questionType)}</td>
                  <td style={{ color: h.correct ? 'var(--good)' : 'var(--bad)' }}>{h.correct ? '正确' : '错误'}</td>
                  <td>{h.responseMs == null ? '–' : `${(h.responseMs / 1000).toFixed(1)} 秒`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
