export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string) {
    super(code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
}

function readErrorCode(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('error' in body)) return null
  const { error } = body
  return typeof error === 'string' ? error : null
}

export async function api<T>(path: string, init: ApiRequest = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  })
  if (!res.ok) {
    let code = 'request_failed'
    try {
      code = readErrorCode(await res.json()) ?? code
    } catch {
      // Non-JSON error body; keep the fallback code.
    }
    throw new ApiError(res.status, code)
  }
  return (await res.json()) as T
}

export interface User {
  id: number
  username: string
  displayName: string | null
  dailyNewLimit: number
}

export interface UserResponse {
  user: User
}

export type WordState = 'new' | 'learning' | 'review' | 'relearning'
export type QuestionType = 'mcq' | 'typing' | 'cloze' | 'listen'

export interface Word {
  id: number
  headword: string
  pos: string | null
  ipa: string | null
  meaningZh: string
  exampleEn: string | null
  exampleZh: string | null
  theme: string | null
  tier: number
  altForms: string | null
  inflections: string | null
}

export interface QueueWord extends Word {
  state: WordState
  isLeech: boolean
}

export interface PoolWord {
  id: number
  headword: string
  pos: string | null
  meaningZh: string
}

export interface Queue {
  dueCount: number
  newCount: number
  newLimit: number
  newToday: number
  due: QueueWord[]
  new: QueueWord[]
  pool: PoolWord[]
}

export interface ReviewResult {
  state: WordState
  dueAt: string
  becameLearnt: boolean
  isLeech: boolean
  lapses: number
}

export interface Summary {
  totalWords: number
  learnt: number
  started: number
  leeches: number
  dueNow: number
  avgAttemptsToLearn: number | null
  reviewsTotal: number
  retention: number | null
  streak: number
  pacePerDay: number
  projectedFinish: string | null
}

export interface DailyStat {
  day: string
  reviews: number
  accuracy: number | null
  minutes: number
  newLearnt: number
}

export interface DailyStatsResponse {
  days: DailyStat[]
}

export interface ForecastDay {
  day: string
  due: number
}

export interface Forecast {
  days: ForecastDay[]
}

export interface ListWord {
  id: number
  headword: string
  pos: string | null
  meaningZh: string
  tier: number
  state: WordState
  dueAt: string | null
  lapses: number | null
  isLeech: boolean
  learntAt: string | null
}

export interface WordList {
  total: number
  words: ListWord[]
}

export interface WordProgress {
  state: WordState
  dueAt: string | null
  lapses: number
  reps: number
  totalAttempts: number
  attemptsToLearn: number | null
  isLeech: boolean
  learntAt: string | null
}

export interface ReviewHistoryEntry {
  reviewedAt: string
  questionType: QuestionType
  correct: boolean
  responseMs: number | null
  stateBefore: WordState | null
}

export interface WordDetailResponse {
  word: Word
  progress: WordProgress | null
  history: ReviewHistoryEntry[]
  avgResponseMs: number | null
  daysToLearn: number | null
}

export interface HardestWord {
  id: number
  headword: string
  meaningZh: string
  attempts: number
  wrong: number
  avgMs: number | null
}

export interface HardestWordsResponse {
  words: HardestWord[]
}

export interface ThemeStat {
  theme: string
  attempts: number
  accuracy: number | null
}

export interface ThemesResponse {
  themes: ThemeStat[]
}

export interface PlacementWordsResponse {
  words: PoolWord[]
}

const TIER_LABEL = ['核心', '必修 *', '选择性必修 **'] as const

export function tierLabel(tier: number): string {
  return TIER_LABEL[tier] ?? TIER_LABEL[0]
}

const STATE_LABEL: Record<WordState, string> = {
  new: '新词',
  learning: '学习中',
  review: '复习中',
  relearning: '重新学习',
}

export function stateLabel(state: WordState): string {
  return STATE_LABEL[state]
}

const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  mcq: '选择题',
  typing: '拼写',
  cloze: '填空',
  listen: '听力',
}

export function questionTypeLabel(type: QuestionType): string {
  return QUESTION_TYPE_LABEL[type]
}
