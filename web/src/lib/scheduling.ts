export interface QueueEntry {
  missed: boolean
}

/**
 * Where a word re-enters the round after a miss.
 *
 * Two things matter: it never comes straight back, and several misses end up spread
 * through the rest of the round instead of bunching into one burst. With nothing else
 * waiting it lands somewhere in the back two thirds; with other repeats already queued
 * it keeps its distance from them.
 */
export function retryIndex(items: QueueEntry[], rand: () => number = Math.random): number {
  const n = items.length
  if (n <= 1) return n

  const waiting: number[] = []
  items.forEach((item, i) => { if (item.missed) waiting.push(i) })

  // Larger queues tolerate wider spacing; small ones only need "not the very next".
  // Once something is already waiting, two slots is the minimum so a pair of misses
  // does not arrive back to back.
  const gap = waiting.length === 0 ? 1 : Math.max(2, Math.min(6, Math.round(n / 6)))
  const from = waiting.length === 0 ? Math.max(1, Math.round(n / 3)) : 1

  const candidates: number[] = []
  for (let at = from; at <= n; at++) {
    if (waiting.every((i) => Math.abs(i - at) >= gap)) candidates.push(at)
  }

  if (candidates.length === 0) {
    // Everything is too close to something else; take the furthest slot instead.
    let best = n
    let bestDistance = -1
    for (let at = 1; at <= n; at++) {
      const distance = Math.min(...waiting.map((i) => Math.abs(i - at)))
      if (distance > bestDistance) { bestDistance = distance; best = at }
    }
    return best
  }

  const picked = candidates[Math.floor(rand() * candidates.length)]
  return picked ?? candidates[candidates.length - 1]!
}
