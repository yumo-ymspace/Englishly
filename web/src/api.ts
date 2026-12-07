export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  })
  if (!res.ok) {
    let code = 'request_failed'
    try {
      code = ((await res.json()) as { error?: string }).error ?? code
    } catch {
      // non-JSON error body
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

export type WordState = 'new' | 'learning' | 'review' | 'relearning'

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

export interface ListWord {
  id: number
  headword: string
  pos: string | null
  meaningZh: string
  tier: number
  state: string
  dueAt: string | null
  lapses: number | null
  isLeech: boolean
  learntAt: string | null
}

export const TIER_LABEL = ['Core', 'Required *', 'Selective **']
