import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, TIER_LABEL, type Word } from '../api'
import { canSpeak, speak } from '../lib/speech'

interface Detail {
  word: Word
  progress: {
    state: string
    dueAt: string | null
    lapses: number
    reps: number
    totalAttempts: number
    attemptsToLearn: number | null
    isLeech: boolean
    learntAt: string | null
  } | null
  history: { reviewedAt: string; questionType: string; correct: boolean; responseMs: number | null; stateBefore: string | null }[]
  avgResponseMs: number | null
  daysToLearn: number | null
}

export default function WordDetail() {
  const { id } = useParams()
  const [d, setD] = useState<Detail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<Detail>(`/words/${id}`).then(setD).catch(() => setError('Could not load this word.'))
  }, [id])

  if (error) return <p className="error">{error}</p>
  if (!d) return <p className="muted">Loading…</p>
  const { word, progress: p } = d

  return (
    <div>
      <p><Link to="/words">← Words</Link></p>
      <div className="card">
        <h1>
          {word.headword} {canSpeak() && <button className="link" onClick={() => speak(word.headword)} aria-label="Pronounce">🔊</button>}
        </h1>
        <p className="muted">{word.ipa} {word.pos ? `· ${word.pos}.` : ''} · {TIER_LABEL[word.tier]}</p>
        <p className="meaning">{word.meaningZh}</p>
        {word.exampleEn && <p>{word.exampleEn}<br /><span className="muted">{word.exampleZh}</span></p>}
      </div>

      <div className="grid" style={{ marginBottom: '1rem' }}>
        <div className="stat"><div className="value">{p?.state ?? 'new'}</div><div className="label">State</div></div>
        <div className="stat"><div className="value">{p?.dueAt && p.state !== 'new' ? new Date(p.dueAt).toLocaleDateString() : '–'}</div><div className="label">Next due</div></div>
        <div className="stat"><div className="value">{p?.attemptsToLearn ?? '–'}</div><div className="label">Attempts to learn</div></div>
        <div className="stat"><div className="value">{d.daysToLearn ?? '–'}</div><div className="label">Days to learn</div></div>
        <div className="stat"><div className="value">{p?.lapses ?? 0}</div><div className="label">Lapses</div></div>
        <div className="stat"><div className="value">{d.avgResponseMs == null ? '–' : `${(d.avgResponseMs / 1000).toFixed(1)}s`}</div><div className="label">Avg response</div></div>
      </div>

      <div className="card">
        <h2>Review history</h2>
        {d.history.length === 0 ? <p className="muted">No reviews yet.</p> : (
          <table>
            <thead><tr><th>When</th><th>Type</th><th>Result</th><th>Time</th></tr></thead>
            <tbody>
              {d.history.map((h, i) => (
                <tr key={i}>
                  <td>{new Date(h.reviewedAt).toLocaleString()}</td>
                  <td>{h.questionType}</td>
                  <td style={{ color: h.correct ? 'var(--good)' : 'var(--bad)' }}>{h.correct ? 'correct' : 'wrong'}</td>
                  <td>{h.responseMs == null ? '–' : `${(h.responseMs / 1000).toFixed(1)}s`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
