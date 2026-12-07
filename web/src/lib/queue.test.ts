import { describe, expect, it } from 'vitest'
import { buildRound, ROUND_SIZE } from './queue'

const many = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i}`)
const isNew = (word: string) => word.startsWith('n')

// Deterministic pseudo-random generator so the tests are repeatable.
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

describe('buildRound', () => {
  it('keeps the day\'s new words when reviews would fill the round', () => {
    // The case that prompted this: a big backlog swallowed the daily new words.
    const round = buildRound(many(300, 'd'), many(10, 'n'), ROUND_SIZE, rng(1))
    expect(round.filter(isNew)).toHaveLength(10)
    expect(round).toHaveLength(ROUND_SIZE + 10)
  })

  it('never drops a new word however many are due', () => {
    const round = buildRound(many(500, 'd'), many(3, 'n'), ROUND_SIZE, rng(2))
    expect(round.filter(isNew)).toHaveLength(3)
    expect(round).toHaveLength(ROUND_SIZE + 3)
  })

  it('caps the review part at one round', () => {
    expect(buildRound(many(300, 'd'), [], ROUND_SIZE, rng(3))).toHaveLength(ROUND_SIZE)
  })

  it('carries every new word when nothing is due', () => {
    const round = buildRound([], many(10, 'n'), ROUND_SIZE, rng(4))
    expect(round).toHaveLength(10)
    expect(new Set(round)).toEqual(new Set(many(10, 'n')))
  })

  it('holds a generous daily limit instead of truncating it', () => {
    const round = buildRound(many(300, 'd'), many(60, 'n'), ROUND_SIZE, rng(5))
    expect(round.filter(isNew)).toHaveLength(60)
  })

  it('returns each question once, losing nothing', () => {
    const round = buildRound(many(50, 'd'), many(10, 'n'), ROUND_SIZE, rng(6))
    expect([...round].sort()).toEqual([...many(ROUND_SIZE, 'd'), ...many(10, 'n')].sort())
  })

  it('mixes the two groups instead of stacking them', () => {
    const round = buildRound(many(40, 'd'), many(10, 'n'), ROUND_SIZE, rng(7))
    const firstNew = round.findIndex(isNew)
    expect(firstNew).toBeGreaterThan(0)
    expect(firstNew).toBeLessThan(round.length - 1)
  })

  it('copes with an empty queue', () => {
    expect(buildRound([], [], ROUND_SIZE, rng(8))).toEqual([])
  })
})
