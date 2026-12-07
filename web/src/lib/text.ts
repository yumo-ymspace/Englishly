export function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ')
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]!
}

export interface TypedCheck {
  correct: boolean
  typo: boolean
}

// Exact match is correct. One wrong, missing or extra letter is tolerated for words of 4+ letters.
export function checkTyped(input: string, accepted: string[]): TypedCheck {
  const given = normalize(input)
  if (!given) return { correct: false, typo: false }
  const targets = accepted.map(normalize).filter(Boolean)
  if (targets.includes(given)) return { correct: true, typo: false }
  const near = targets.some((t) => t.length >= 4 && editDistance(given, t) === 1)
  return { correct: near, typo: near }
}

export interface Cloze {
  text: string
  answer: string
}

export function buildCloze(example: string, forms: string[]): Cloze | null {
  const unique = [...new Set(forms.map((f) => f.trim()).filter(Boolean))].sort((a, b) => b.length - a.length)
  for (const form of unique) {
    const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?<![A-Za-z])(${escaped})(?![A-Za-z])`, 'i')
    const match = re.exec(example)
    if (!match) continue
    const answer = match[1]
    if (answer === undefined) continue
    return { text: example.replace(re, '_____'), answer }
  }
  return null
}

export function splitList(s: string | null | undefined): string[] {
  return s ? s.split('|').map((x) => x.trim()).filter(Boolean) : []
}

export function firstMeaning(meaningZh: string): string {
  return meaningZh.split('\n')[0] ?? meaningZh
}

export function shuffle<T>(items: T[], rand: () => number = Math.random): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const current = a[i]!
    const swap = a[j]!
    a[i] = swap
    a[j] = current
  }
  return a
}
