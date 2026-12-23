import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import {
  api, questionTypeLabel, type PoolWord, type QuestionType, type Queue, type QueueWord, type ReviewRelation, type ReviewResult,
} from '../api'
import { Spinner, StudySkeleton } from '../components/Loading'
import { hasSpeech, speak } from '../lib/speech'
import { retryIndex } from '../lib/scheduling'
import { mergeOutcome } from '../lib/outcome'
import { buildRound } from '../lib/queue'
import { forcedIndex, pickQuestionType } from '../lib/question'
import { buildCloze, firstMeaning, shuffle, splitList } from '../lib/text'

interface Item {
  key: number
  word: QueueWord
  missed: boolean
  /** The set's guaranteed production question. */
  forceTyped: boolean
}

interface Option {
  id: number
  text: string
}

interface Question {
  type: QuestionType
  options: Option[]
  cloze: { text: string; answer: string } | null
}

function buildOptions(word: QueueWord, pool: PoolWord[]): Option[] {
  const correct = firstMeaning(word.meaningZh)
  const usable = pool.filter((p) => p.id !== word.id && firstMeaning(p.meaningZh) !== correct)
  const samePos = shuffle(usable.filter((p) => p.pos === word.pos))
  const others = shuffle(usable.filter((p) => p.pos !== word.pos))
  const distractors = [...samePos, ...others].slice(0, 3)
  return shuffle([{ id: word.id, text: correct }, ...distractors.map((d) => ({ id: d.id, text: firstMeaning(d.meaningZh) }))])
}

function buildQuestion(item: Item, pool: PoolWord[]): Question {
  const { word, missed, forceTyped } = item
  const cloze = word.exampleEn
    ? buildCloze(word.exampleEn, [word.headword, ...splitList(word.altForms), ...splitList(word.inflections)])
    : null
  const type = pickQuestionType({
    isNew: word.state === 'new',
    missed,
    forceTyped,
    hasCloze: cloze !== null,
    hasSpeech: hasSpeech(),
    roll: Math.random(),
  })
  const options = type === 'mcq' || type === 'listen' ? buildOptions(word, pool) : []
  return { type, options, cloze: type === 'cloze' ? cloze : null }
}

// Hearing the word is the answer for a production question, so only the types where
// it is free reinforcement play on their own.
function autoplays(type: QuestionType): boolean {
  return type === 'mcq' || type === 'listen'
}

function elapsedMs(startedAt: number): number {
  return Math.round(performance.now() - startedAt)
}

interface Outcome {
  /** The item this verdict belongs to; a reply for any other item is ignored. */
  key: number
  correct: boolean
  credited: boolean
  requeue: boolean
  relation: ReviewRelation
  note: string | null
  chosenId?: number
  learnt: boolean
}

export default function Study(): ReactElement {
  const [pool, setPool] = useState<PoolWord[]>([])
  const [items, setItems] = useState<Item[] | null>(null)
  const [total, setTotal] = useState(0)
  const [doneCount, setDoneCount] = useState(0)
  const [attempts, setAttempts] = useState({ right: 0, wrong: 0 })
  const [learntNow, setLearntNow] = useState<string[]>([])
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [typed, setTyped] = useState('')
  const [hintUsed, setHintUsed] = useState(false)
  const [grading, setGrading] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(0)
  const [round, setRound] = useState(0)
  const startedAt = useRef(0)
  const keyCounter = useRef(0)
  // Guards against a double Enter or double click consuming two questions at once.
  const advancedFor = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    api<Queue>('/queue')
      .then((q) => {
        if (cancelled) return
        // Reviews fill a normal round; the day's new words are added on top so a
        // backlog can never crowd them out.
        const all = buildRound(q.due, q.new)
        // One item per set is always a production question, so a set of new words
        // is never all multiple choice.
        const forced = forcedIndex(all)
        setPool(q.pool)
        setItems(all.map((word, i) => ({ key: keyCounter.current++, word, missed: false, forceTyped: i === forced })))
        setTotal(all.length)
        setDoneCount(0)
        setAttempts({ right: 0, wrong: 0 })
        setLearntNow([])
        setOutcome(null)
        setTyped('')
        setHintUsed(false)
        setError('')
      })
      .catch(() => !cancelled && setError('无法加载今日单词，请确认服务器是否在运行。'))
    return () => { cancelled = true }
  }, [round])

  const current = items?.[0] ?? null
  const question = useMemo(() => (current ? buildQuestion(current, pool) : null), [current, pool])

  useEffect(() => {
    if (!current || !question) return
    startedAt.current = performance.now()
    if (autoplays(question.type)) speak(current.word.headword)
  }, [current, question])

  const next = useCallback(() => {
    if (!outcome || advancedFor.current === outcome.key) return
    advancedFor.current = outcome.key
    setItems((prev) => {
      if (!prev || prev.length === 0) return prev
      const [head, ...rest] = prev
      // Only the item this outcome was given for may be consumed.
      if (!head || head.key !== outcome.key) return prev
      // Anything that has not settled comes back later in the same round.
      if (!outcome.requeue) return rest
      const retry: Item = { key: keyCounter.current++, word: head.word, missed: true, forceTyped: false }
      const at = retryIndex(rest)
      return [...rest.slice(0, at), retry, ...rest.slice(at)]
    })
    if (!outcome.requeue) setDoneCount((n) => n + 1)
    setOutcome(null)
    setTyped('')
    setHintUsed(false)
  }, [outcome])

  useEffect(() => {
    if (!outcome) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); next() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [outcome, next])

  function reload(): void {
    setError('')
    setItems(null)
    setRound((r) => r + 1)
  }

  function verdictOf(r: ReviewResult, key: number): Outcome {
    return {
      key,
      correct: r.correct,
      credited: r.credited,
      requeue: r.requeue,
      relation: r.relation,
      note: r.note,
      learnt: r.becameLearnt,
    }
  }

  /** Multiple choice: the shown verdict is corrected in place by the server's. */
  function applyResult(r: ReviewResult, key: number, word: QueueWord): void {
    // A reply may only touch the question it answers - see lib/outcome.ts.
    setOutcome((o) => mergeOutcome(o, key, {
      correct: r.correct,
      credited: r.credited,
      requeue: r.requeue,
      relation: r.relation,
      note: r.note,
      learnt: r.becameLearnt,
    }))
    if (r.becameLearnt) setLearntNow((l) => [...l, word.headword])
  }

  async function recordChoice(correct: boolean, chosenId?: number): Promise<void> {
    if (!current || !question || outcome) return
    const key = current.key
    const word = current.word
    const responseMs = elapsedMs(startedAt.current)
    setError('')
    setOutcome({ key, correct, credited: correct, requeue: !correct, relation: correct ? 'same' : 'wrong', note: null, chosenId, learnt: false })
    setAttempts((a) => ({ right: a.right + (correct ? 1 : 0), wrong: a.wrong + (correct ? 0 : 1) }))
    setSaving((n) => n + 1)
    try {
      const r = await api<ReviewResult>('/review', {
        method: 'POST',
        body: { wordId: word.id, questionType: question.type, correct, responseMs },
      })
      applyResult(r, key, word)
    } catch {
      setError('无法保存刚才的答案，请检查服务器连接。')
    } finally {
      setSaving((n) => Math.max(0, n - 1))
    }
  }

  async function submitTyped(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (!current || outcome || grading || !typed.trim()) return
    const key = current.key
    const word = current.word
    const responseMs = elapsedMs(startedAt.current)
    setError('')
    setGrading(true)
    setSaving((n) => n + 1)
    try {
      const r = await api<ReviewResult>('/review', {
        method: 'POST',
        body: {
          wordId: word.id,
          questionType: question?.type ?? 'typing',
          answer: typed,
          hintUsed,
          responseMs,
        },
      })
      if (r.unverified) {
        setOutcome({ ...verdictOf(r, key), correct: false, credited: false, requeue: true, relation: 'unverified', learnt: false })
      } else {
        setAttempts((a) => ({ right: a.right + (r.correct ? 1 : 0), wrong: a.wrong + (r.correct ? 0 : 1) }))
        // A typed answer holds no verdict until the server gives one, so this reply
        // creates the panel rather than correcting one. It cannot be stale: the next
        // button only appears once an outcome exists, so the question cannot have moved.
        setOutcome(verdictOf(r, key))
        if (r.becameLearnt) setLearntNow((l) => [...l, word.headword])
      }
    } catch {
      setError('无法验证刚才的答案，请检查服务器连接。')
    } finally {
      setGrading(false)
      setSaving((n) => Math.max(0, n - 1))
    }
  }

  function revealAudio(): void {
    if (!current) return
    setHintUsed(true)
    speak(current.word.headword)
  }

  if (error && !items) {
    return (
      <div className="card empty-card">
        <p className="error" style={{ marginBottom: '1rem' }}>{error}</p>
        <button className="primary" onClick={reload}>重试</button>
      </div>
    )
  }
  if (!items) return <StudySkeleton />

  if (!current || !question) {
    const finished = total > 0
    const accuracy = attempts.right + attempts.wrong ? Math.round((attempts.right / (attempts.right + attempts.wrong)) * 100) : null
    return (
      <div className={`card ${finished ? 'completion-card' : 'empty-card'}`}>
        {finished && (
          <div className="confetti" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => <i key={i} />)}
          </div>
        )}
        <div className={finished ? 'completion-badge' : 'empty-icon'} aria-hidden="true">✓</div>
        <h1>{finished ? '本轮学习完成' : '现在没有需要学习的单词'}</h1>
        {finished && (
          <p className="completion-summary">
            共 {total} 个单词 · 答对 {attempts.right} 个，答错 {attempts.wrong} 个{accuracy != null ? ` · 正确率 ${accuracy}%` : ''}
          </p>
        )}
        {learntNow.length > 0 && <p className="completion-learnt">新掌握：<strong>{learntNow.join('、')}</strong></p>}
        {error && <p className="error">{error}</p>}
        <div className="row">
          {finished && <button className="primary" onClick={reload}>再来一轮</button>}
          <Link className="btn" to="/">首页</Link>
        </div>
      </div>
    )
  }

  const w = current.word
  const meaning = firstMeaning(w.meaningZh)
  // The inverse exercise is typed too, but hearing the target word would not help.
  const needsInput = question.type === 'typing' || question.type === 'cloze' || question.type === 'synonym'
  const hintable = question.type === 'typing' || question.type === 'cloze'

  return (
    <div>
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <span className="muted small">
          {doneCount} / {total}
          {saving > 0 && <span className="saving-dot"><Spinner size={11} label="保存中…" /></span>}
        </span>
        <Link to="/" className="small">结束学习</Link>
      </div>
      <div className="progress"><div style={{ transform: `scaleX(${total ? doneCount / total : 0})` }} /></div>

      <div className="card question" key={current.key}>
        <div className={`q-chip type-${question.type}`}>{questionTypeLabel(question.type)}</div>
        {question.type === 'mcq' && (
          <>
            <div className="prompt">{w.headword}</div>
            <div className="sub">{w.ipa ?? ''} {w.pos ? `· ${w.pos}.` : ''}</div>
            {hasSpeech() && (
              <button className="audio-hint" onClick={() => speak(w.headword)} aria-label={`朗读 ${w.headword}`}>
                🔊 听发音
              </button>
            )}
            {current.missed && <p className="small muted">这个词刚才答错了，再试一次。</p>}
          </>
        )}
        {question.type === 'listen' && (
          <>
            <div className="prompt">🔊 听发音</div>
            <button className="audio-hint" onClick={() => speak(w.headword)}>再听一次</button>
          </>
        )}
        {question.type === 'typing' && (
          <>
            <div className="prompt prompt-medium">{meaning}</div>
            <div className="sub">{w.pos ? `${w.pos}. ` : ''}输入英文单词</div>
          </>
        )}
        {question.type === 'cloze' && question.cloze && (
          <>
            <div className="cloze">{question.cloze.text}</div>
            <div className="sub">{w.exampleZh ?? meaning}</div>
          </>
        )}
        {question.type === 'synonym' && (
          <>
            <div className="prompt prompt-medium">{meaning}</div>
            <div className="sub">
              用另一个英文单词或短语表达这个意思，<strong>不要用 {w.headword}</strong>。
            </div>
          </>
        )}

        {hintable && hasSpeech() && !outcome && (
          <button
            className={`audio-hint${hintUsed ? ' used' : ''}`}
            onClick={revealAudio}
            aria-label="听发音，这是一条提示"
          >
            {hintUsed ? '🔊 再听一次' : '🔊 听发音（提示）'}
          </button>
        )}
        {hintable && hintUsed && !outcome && (
          <p className="hint-note">已使用提示：这道题不算完整正确，这个单词会再出现一次。</p>
        )}

        {(question.type === 'mcq' || question.type === 'listen') && (
          <div className="options">
            {question.options.map((o) => {
              const state = outcome ? (o.id === w.id ? 'right' : o.id === outcome.chosenId ? 'wrong' : '') : ''
              return (
                <button
                  key={o.id}
                  className={`option ${state}`}
                  disabled={!!outcome}
                  onClick={() => void recordChoice(o.id === w.id, o.id)}
                >
                  {o.text}
                </button>
              )
            })}
          </div>
        )}

        {needsInput && (
          <form className="typing" onSubmit={(e) => void submitTyped(e)}>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={!!outcome || grading}
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="输入答案"
            />
            <button className="primary" type="submit" disabled={!!outcome || grading || !typed.trim()} aria-busy={grading}>
              {grading ? <Spinner size={14} label="判定中…" /> : '检查'}
            </button>
          </form>
        )}

        {outcome && (
          <div className={`feedback ${outcome.relation === 'unverified' ? 'neutral' : outcome.correct ? 'good' : 'bad'}`}>
            <div>
              <span className="headword">{w.headword}</span>
              {w.ipa && <span className="muted"> {w.ipa}</span>}
              {hasSpeech() && (
                <button className="link speak-btn" style={{ marginLeft: '0.5rem' }} onClick={() => speak(w.headword)} aria-label={`朗读 ${w.headword}`}>🔊</button>
              )}
              {w.isLeech && <span className="badge warn">易错词</span>}
              {outcome.learnt && <span className="badge">已掌握！</span>}
            </div>
            {outcome.relation === 'unverified'
              ? <p className="small muted">{outcome.note ?? '暂时没能验证这个答案，不计分。'}</p>
              : outcome.correct
                ? <p className="small" style={{ color: 'var(--good)' }}>{outcome.credited ? '正确' : '正确，但不算完整掌握。'}</p>
                : <p className="small" style={{ color: 'var(--bad)' }}>不太对。</p>}
            {outcome.note && outcome.relation !== 'unverified' && <p className="small muted">{outcome.note}</p>}
            <p className="meaning">{w.meaningZh}</p>
            {w.exampleEn && <p className="small">{w.exampleEn}<br /><span className="muted">{w.exampleZh}</span></p>}
            {w.isLeech && w.exampleEn && <p className="small muted">这个词总是记不住。把例句大声读一遍。</p>}
            <div className="row" style={{ marginTop: '0.5rem' }}>
              <button className="primary" autoFocus onClick={next}>下一个</button>
              <span className="muted small">
                {saving > 0 ? <Spinner size={12} label="保存中…" /> : '或按回车键'}
              </span>
            </div>
          </div>
        )}
        {error && <p className="error small">{error}</p>}
      </div>
    </div>
  )
}
