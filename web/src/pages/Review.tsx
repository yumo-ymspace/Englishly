import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import {
  api, ApiError, questionTypeLabel, relationLabel,
  type JudgeCall, type JudgeCallsResponse, type JudgeCounts, type QuestionType,
} from '../api'
import { ReviewSkeleton, Spinner } from '../components/Loading'
import { firstMeaning } from '../lib/text'

type Filter = 'pending' | 'unverified' | 'all'

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'pending', label: '待处理' },
  { id: 'unverified', label: '无法判断' },
  { id: 'all', label: '全部' },
]

// One model, one question: which relation is actually right? The current verdict is
// preselected, so confirming is a single click and correcting is a single click.
const CHOICES: Array<{ relation: string; label: string }> = [
  { relation: 'same', label: '就是这个词' },
  { relation: 'inflection', label: '词形' },
  { relation: 'synonym', label: '同义词' },
  { relation: 'wrong', label: '不对' },
]

function sourceLabel(source: string): string {
  if (source === 'jev') return 'Jev'
  if (source === 'llm') return '对话模型'
  return '规则'
}

function when(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const EMPTY: JudgeCallsResponse = {
  calls: [],
  counts: { pending: 0, confirmed: 0, corrected: 0, unverified: 0, total: 0 },
}

export default function Review(): ReactElement {
  const [filter, setFilter] = useState<Filter>('pending')
  const [reloadKey, setReloadKey] = useState(0)
  const [data, setData] = useState<JudgeCallsResponse | null>(null)
  const [counts, setCounts] = useState<JudgeCounts | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    api<JudgeCallsResponse>(`/admin/judge-calls?status=${filter}`)
      .then((r) => {
        if (cancelled) return
        setData(r)
        setCounts(r.counts)
        setError('')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setData(EMPTY)
        setError(err instanceof ApiError && err.status === 403
          ? '这个页面只对教师账号开放。请在 server/.env 的 TEACHER_USERNAMES 里加上你的用户名。'
          : '无法加载审核队列，请检查服务器连接。')
      })
    return () => { cancelled = true }
  }, [filter, reloadKey])

  async function decide(call: JudgeCall, relation: string): Promise<void> {
    setBusyId(call.id)
    setNotice('')
    setError('')
    try {
      const r = await api<{ status: string }>(`/admin/judge-calls/${call.id}`, {
        method: 'POST',
        body: { relation },
      })
      setNotice(r.status === 'confirmed'
        ? `已确认：${call.answerText} 判为「${relationLabel(relation)}」，以后按这个规则判。`
        : `已改判为「${relationLabel(relation)}」，以后按这个规则判。`)
      setReloadKey((n) => n + 1)
    } catch {
      setError('无法保存这条判定。')
    } finally {
      setBusyId(null)
    }
  }

  async function undo(call: JudgeCall): Promise<void> {
    setBusyId(call.id)
    setNotice('')
    try {
      await api<{ status: string }>(`/admin/judge-calls/${call.id}`, { method: 'DELETE' })
      setNotice('已撤销这条规则，之后会重新交给模型判断。')
      setReloadKey((n) => n + 1)
    } catch {
      setError('无法撤销这条判定。')
    } finally {
      setBusyId(null)
    }
  }

  if (!data) return <ReviewSkeleton />

  const calls = data.calls

  return (
    <div>
      <h1>审核判定</h1>
      <p className="muted small" style={{ marginBottom: '0.75rem' }}>
        规则判不了的答案会交给模型。你在这里的每一次确认或改判都会变成一条规则，同一个答案以后不再询问模型。
      </p>

      {counts && (
        <div className="counts">
          <span>待处理 <b>{counts.pending}</b></span>
          <span>已确认 <b>{counts.confirmed}</b></span>
          <span>已改判 <b>{counts.corrected}</b></span>
          <span>其中无法判断 <b>{counts.unverified}</b></span>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="筛选判定">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            className={`tab${filter === f.id ? ' on' : ''}`}
            onClick={() => { setError(''); setFilter(f.id) }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="small" style={{ color: 'var(--good)' }}>{notice}</p>}

      {calls.length === 0 && !error && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">
            {filter === 'pending' ? '没有待处理的判定。' : '这里还没有记录。'}
          </p>
          <p className="small muted">
            只有规则判不了的答案才会出现在这里；如果能进到这里，说明它当时需要一次模型判断。
          </p>
        </div>
      )}

      {calls.map((call) => {
        const pending = call.status === 'pending'
        return (
          <div className="card judge-call" key={call.id}>
            <div className="row spread">
              <div>
                <Link className="judge-word" to={`/words/${call.wordId}`}>{call.headword}</Link>
                <span className="muted small"> {call.pos ? `${call.pos}. ` : ''}{firstMeaning(call.meaningZh)}</span>
              </div>
              <span className={`badge${call.verdict === 'unverified' ? ' warn' : ''}`}>
                {pending && call.verdict !== 'unverified'
                  ? `判为${relationLabel(call.verdict)}`
                  : relationLabel(call.decided ?? call.verdict)}
              </span>
            </div>

            <p className="judge-answer">
              学习者写了 <strong>{call.answerText}</strong>
            </p>
            <p className="small muted">
              {questionTypeLabel(call.exercise as QuestionType)} · {sourceLabel(call.source)}
              {call.confidence != null ? ` · 置信度 ${Math.round(call.confidence * 100)}%` : ' · 没有给出置信度'}
              {` · ${when(call.createdAt)}`}
            </p>

            <div className="tabs" role="group" aria-label={`裁定 ${call.answerText}`}>
              {CHOICES.map((choice) => {
                const current = (pending ? call.verdict : call.decided) === choice.relation
                return (
                  <button
                    key={choice.relation}
                    className={`tab${current ? ' on' : ''}`}
                    disabled={busyId === call.id}
                    onClick={() => void decide(call, choice.relation)}
                    aria-pressed={current}
                  >
                    {current ? '✓ ' : ''}{choice.label}
                  </button>
                )
              })}
            </div>

            {busyId === call.id && <p className="small muted"><Spinner size={12} label="保存中…" /></p>}
            {!pending && (
              <button className="link small" onClick={() => void undo(call)} disabled={busyId === call.id}>
                撤销这条规则
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
