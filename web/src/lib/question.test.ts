import { describe, expect, it } from 'vitest'
import { forcedIndex, pickQuestionType, type TypeInput } from './question'

const base: TypeInput = { isNew: false, missed: false, forceTyped: false, hasCloze: true, hasSpeech: true, roll: 0.5 }

const typed = new Set(['typing', 'cloze', 'synonym'])

describe('pickQuestionType', () => {
  it('keeps a brand-new word as recognition', () => {
    expect(pickQuestionType({ ...base, isNew: true })).toBe('mcq')
  })

  it('keeps a repeat of a missed word as recognition', () => {
    expect(pickQuestionType({ ...base, missed: true })).toBe('mcq')
    expect(pickQuestionType({ ...base, isNew: true, missed: true, forceTyped: true })).toBe('mcq')
  })

  it('asks the forced item to produce the word', () => {
    expect(pickQuestionType({ ...base, isNew: true, forceTyped: true })).toBe('cloze')
    expect(pickQuestionType({ ...base, forceTyped: true })).toBe('cloze')
  })

  it('falls back to typing when there is no example sentence', () => {
    expect(pickQuestionType({ ...base, isNew: true, forceTyped: true, hasCloze: false })).toBe('typing')
  })

  it('draws from the easy types for a word already met', () => {
    expect(pickQuestionType({ ...base, roll: 0 })).toBe('mcq')
    expect(pickQuestionType({ ...base, roll: 0.99 })).toBe('listen')
    expect(pickQuestionType({ ...base, roll: 0.99, hasSpeech: false })).toBe('cloze')
    expect(pickQuestionType({ ...base, roll: 0.99, hasSpeech: false, hasCloze: false })).toBe('synonym')
  })

  it('never rolls past the end of the type list', () => {
    for (let i = 0; i <= 100; i++) {
      expect(['mcq', 'typing', 'synonym', 'cloze', 'listen']).toContain(pickQuestionType({ ...base, roll: i / 100 }))
    }
  })
})

describe('forcedIndex', () => {
  it('has no answer for an empty set', () => {
    expect(forcedIndex([])).toBe(-1)
  })

  it('prefers a word the learner has already met, at the end of the set', () => {
    expect(forcedIndex([{ state: 'review' }, { state: 'new' }, { state: 'review' }, { state: 'new' }])).toBe(2)
  })

  it('still picks one in a set that is entirely new words', () => {
    const allNew = Array.from({ length: 10 }, () => ({ state: 'new' }))
    expect(forcedIndex(allNew)).toBe(9)
  })
})

describe('one production question per set', () => {
  const round = (states: string[]) => {
    const at = forcedIndex(states.map((state) => ({ state })))
    return states.map((state, i) => pickQuestionType({
      ...base, isNew: state === 'new', forceTyped: i === at,
    }))
  }

  it('gives a set of ten new words exactly one typed question', () => {
    const types = round(Array.from({ length: 10 }, () => 'new'))
    expect(types.filter((t) => typed.has(t))).toEqual(['cloze'])
    expect(types).toHaveLength(10)
  })

  it('gives a set of review words at least one typed question', () => {
    // 0.5 maps to a different slot as the list grows, so pin it to the plain draw.
    const types = round(Array.from({ length: 6 }, () => 'review'))
    expect(types.filter((t) => typed.has(t)).length).toBeGreaterThanOrEqual(1)
  })

  it('never asks for production on a missed word', () => {
    // The forced index would be 1, but that item is a repeat of a missed word.
    const at = forcedIndex([{ state: 'review' }, { state: 'review' }])
    const retry = pickQuestionType({ ...base, missed: true, forceTyped: 1 === at })
    expect(retry).toBe('mcq')
  })
})
