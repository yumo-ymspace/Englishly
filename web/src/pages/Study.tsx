import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { api, type PoolWord, type QuestionType, type Queue, type QueueWord, type ReviewResult } from '../api'
import { Spinner, StudySkeleton } from '../components/Loading'
import { canSpeak, speak } from '../lib/speech'
import { buildCloze, checkTyped, firstMeaning, shuffle, splitList } from '../lib/text'

const ROUND_SIZE = 40

interface Item {
  key: number
  word: QueueWord
  missed: boolean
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
  const { word, missed } = item
  const cloze = word.exampleEn
    ? buildCloze(word.exampleEn, [word.headword, ...splitList(word.altForms), ...splitList(word.inflections)])
    : null
  let type: QuestionType = 'mcq'
  if (word.state !== 'new' && !missed) {
    const choices: QuestionType[] = ['mcq', 'typing']
    if (cloze) choices.push('cloze')
    if (canSpeak()) choices.push('listen')
    type = choices[Math.floor(Math.random() * choices.length)] ?? 'mcq'
  }
  const options = type === 'mcq' || type === 'listen' ? buildOptions(word, pool) : []
  return { type, options, cloze: type === 'cloze' ? cloze : null }
}

interface Outcome {
  correct: boolean
  typo: boolean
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
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(0)
  const [round, setRound] = useState(0)
  const startedAt = useRef(0)
  const keyCounter = useRef(0)

  useEffect(() => {
    let cancelled = false
    api<Queue>('/queue')
      .then((q) => {
        if (cancelled) return
        const all = [...q.due, ...q.new].slice(0, ROUND_SIZE)
        setPool(q.pool)
        setItems(all.map((word) => ({ key: keyCounter.current++, word, missed: false })))
        setTotal(all.length)
        setDoneCount(0)
        setAttempts({ right: 0, wrong: 0 })
        setLearntNow([])
        setOutcome(null)
        setTyped('')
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
    if (question.type === 'listen') speak(current.word.headword)
  }, [current, question])

  const next = useCallback(() => {
    setItems((prev) => {
      if (!prev || !outcome || prev.length === 0) return prev
      const [head, ...rest] = prev
      if (!head) return prev
      if (outcome.correct) return rest
      const retry: Item = { key: keyCounter.current++, word: head.word, missed: true }
      const at = Math.min(3, rest.length)
      return [...rest.slice(0, at), retry, ...rest.slice(at)]
    })
    if (outcome?.correct) setDoneCount((n) => n + 1)
    setOutcome(null)
    setTyped('')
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

  async function record(correct: boolean, typo: boolean, chosenId?: number): Promise<void> {
    if (!current || !question || outcome) return
    const responseMs = Math.round(performance.now() - startedAt.current)
    setError('')
    setOutcome({ correct, typo, chosenId, learnt: false })
    setAttempts((a) => ({ right: a.right + (correct ? 1 : 0), wrong: a.wrong + (correct ? 0 : 1) }))
    setSaving((n) => n + 1)
    try {
      const r = await api<ReviewResult>('/review', {
        method: 'POST',
        body: { wordId: current.word.id, questionType: question.type, correct, responseMs },
      })
      if (r.becameLearnt) {
        setLearntNow((l) => [...l, current.word.headword])
        setOutcome((o) => (o ? { ...o, learnt: true } : o))
      }
    } catch {
      setError('无法保存刚才的答案，请检查服务器连接。')
    } finally {
      setSaving((n) => Math.max(0, n - 1))
    }
  }

  function submitTyped(e: FormEvent): void {
    e.preventDefault()
    if (!current || outcome || !typed.trim()) return
    const accepted = [current.word.headword, ...splitList(current.word.altForms)]
    const r = checkTyped(typed, question?.type === 'cloze' && question.cloze ? [question.cloze.answer, ...accepted] : accepted)
    void record(r.correct, r.typo)
  }

  if (error && !items) {
    return (
      <div className="card" style={{ textAlign: 'center' }}>
        <p className="error">{error}</p>
        <button className="primary" onClick={reload}>重试</button>
      </div>
    )
  }
  if (!items) return <StudySkeleton />

  if (!current || !question) {
    const accuracy = attempts.right + attempts.wrong ? Math.round((attempts.right / (attempts.right + attempts.wrong)) * 100) : null
    return (
      <div className="card" style={{ textAlign: 'center' }}>
        <h1>{total === 0 ? '现在没有需要学习的单词' : '本轮学习完成'}</h1>
        {total > 0 && (
          <p className="muted">
            共 {total} 个单词 · 答对 {attempts.right} 个，答错 {attempts.wrong} 个{accuracy != null ? ` · 正确率 ${accuracy}%` : ''}
          </p>
        )}
        {learntNow.length > 0 && <p>新掌握：<strong>{learntNow.join('、')}</strong></p>}
        {error && <p className="error">{error}</p>}
        <div className="row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
          {total > 0 && <button className="primary" onClick={reload}>再来一轮</button>}
          <Link className="btn" to="/">首页</Link>
        </div>
      </div>
    )
  }

  const w = current.word
  const meaning = firstMeaning(w.meaningZh)

  return (
    <div>
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <span className="muted small">{doneCount} / {total}</span>
        <Link to="/" className="small">结束学习</Link>
      </div>
      <div className="progress"><div style={{ transform: `scaleX(${total ? doneCount / total : 0})` }} /></div>

      <div className="card question">
        {question.type === 'mcq' && (
          <>
            <div className="prompt">{w.headword}</div>
            <div className="sub">{w.ipa ?? ''} {w.pos ? `· ${w.pos}.` : ''}</div>
            {current.missed && <p className="small muted">这个词刚才答错了，再试一次。</p>}
          </>
        )}
        {question.type === 'listen' && (
          <>
            <div className="prompt">🔊 听发音</div>
            <button onClick={() => speak(w.headword)}>再听一次</button>
          </>
        )}
        {question.type === 'typing' && (
          <>
            <div className="prompt" style={{ fontSize: '1.5rem' }}>{meaning}</div>
            <div className="sub">{w.pos ? `${w.pos}. ` : ''}输入英文单词</div>
          </>
        )}
        {question.type === 'cloze' && question.cloze && (
          <>
            <div className="cloze">{question.cloze.text}</div>
            <div className="sub">{w.exampleZh ?? meaning}</div>
          </>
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
                  onClick={() => void record(o.id === w.id, false, o.id)}
                >
                  {o.text}
                </button>
              )
            })}
          </div>
        )}

        {(question.type === 'typing' || question.type === 'cloze') && (
          <form className="typing" onSubmit={submitTyped}>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={!!outcome}
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="输入答案"
            />
            <button className="primary" type="submit" disabled={!!outcome || !typed.trim()}>检查</button>
          </form>
        )}

        {outcome && (
          <div className={`feedback ${outcome.correct ? 'good' : 'bad'}`}>
            <div>
              <span className="headword">{w.headword}</span>
              {w.ipa && <span className="muted"> {w.ipa}</span>}
              {canSpeak() && <button className="link" style={{ marginLeft: '0.5rem' }} onClick={() => speak(w.headword)} aria-label="朗读">🔊</button>}
              {w.isLeech && <span className="badge warn">易错词</span>}
              {outcome.learnt && <span className="badge">已掌握！</span>}
            </div>
            {outcome.correct
              ? <p className="small" style={{ color: 'var(--good)' }}>{outcome.typo ? '正确，但请注意拼写。' : '正确'}</p>
              : <p className="small" style={{ color: 'var(--bad)' }}>不太对。</p>}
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
