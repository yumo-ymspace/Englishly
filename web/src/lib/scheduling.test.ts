import { describe, expect, it } from 'vitest'
import { retryIndex } from './scheduling'

const plain = (n: number) => Array.from({ length: n }, () => ({ missed: false }))
const withRetryAt = (n: number, ...at: number[]) =>
  Array.from({ length: n }, (_, i) => ({ missed: at.includes(i) }))

// Deterministic pseudo-random generator so the tests are repeatable.
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

describe('retryIndex', () => {
  it('appends when there is nothing left', () => {
    expect(retryIndex([], () => 0)).toBe(0)
    expect(retryIndex(plain(1), () => 0)).toBe(1)
  })

  it('never repeats the same word straight back', () => {
    const rand = rng(7)
    for (let i = 0; i < 50; i++) {
      const at = retryIndex(plain(6), rand)
      expect(at).toBeGreaterThanOrEqual(1)
      expect(at).toBeLessThanOrEqual(6)
    }
  })

  it('lands in the back two thirds when nothing else is waiting', () => {
    expect(retryIndex(plain(6), () => 0)).toBe(2)
    expect(retryIndex(plain(40), () => 0)).toBe(13)
    expect(retryIndex(plain(40), () => 0.999)).toBe(40)
  })

  it('uses the whole tail, not just one slot', () => {
    const rand = rng(3)
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) seen.add(retryIndex(plain(10), rand))
    expect(seen.size).toBeGreaterThan(4)
  })

  it('keeps away from a word that is already waiting', () => {
    const rand = rng(11)
    for (let i = 0; i < 100; i++) {
      expect(retryIndex(withRetryAt(10, 5), rand)).not.toBe(5)
    }
  })

  it('spreads several misses apart', () => {
    // A 40-item remainder with one repeat already at 20 keeps 6 slots clear either side.
    const rand = rng(5)
    for (let i = 0; i < 100; i++) {
      expect(Math.abs(retryIndex(withRetryAt(40, 20), rand) - 20)).toBeGreaterThanOrEqual(6)
    }
  })

  it('spreads two misses through the last few words instead of bunching them', () => {
    // The case from the request: five words left, two of them wrong. The second
    // repeat should not land right beside the first.
    const rand = rng(9)
    const seen: number[] = []
    for (let i = 0; i < 200; i++) {
      const first = retryIndex(plain(5), rand)
      // The retry is spliced into the queue, so the next call sees six items.
      const second = retryIndex(withRetryAt(6, first), rand)
      expect(Math.abs(second - first)).toBeGreaterThanOrEqual(2)
      seen.push(second)
    }
    expect(new Set(seen).size).toBeGreaterThan(1)
  })

  it('puts a second repeat towards the end of a short remainder', () => {
    const at = retryIndex(withRetryAt(5, 2), () => 0.999)
    expect(at).toBe(5)
  })

  it('handles a queue that is wall-to-wall repeats', () => {
    const crowded = withRetryAt(6, 1, 2, 3, 4, 5, 6)
    const at = retryIndex(crowded, () => 0)
    expect(at).toBeGreaterThanOrEqual(1)
    expect(at).toBeLessThanOrEqual(6)
  })
})
