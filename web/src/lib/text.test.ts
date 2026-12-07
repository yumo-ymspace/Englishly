import { describe, expect, it } from 'vitest'
import { buildCloze, checkTyped, editDistance } from './text'

describe('editDistance', () => {
  it('counts single edits', () => {
    expect(editDistance('abandon', 'abandon')).toBe(0)
    expect(editDistance('abandon', 'abandn')).toBe(1)
    expect(editDistance('abandon', 'abandxn')).toBe(1)
    expect(editDistance('abandon', 'abbandon')).toBe(1)
    expect(editDistance('abandon', 'abadnon')).toBe(2)
  })
})

describe('checkTyped', () => {
  it('accepts exact answers ignoring case and spaces', () => {
    expect(checkTyped('  Colour ', ['colour', 'color'])).toEqual({ correct: true, typo: false })
  })
  it('accepts the alternative spelling', () => {
    expect(checkTyped('color', ['colour', 'color'])).toEqual({ correct: true, typo: false })
  })
  it('tolerates one-letter typos in longer words', () => {
    expect(checkTyped('abandn', ['abandon'])).toEqual({ correct: true, typo: true })
  })
  it('rejects two errors', () => {
    expect(checkTyped('abadnon', ['abandon']).correct).toBe(false)
  })
  it('requires exact spelling for short words', () => {
    expect(checkTyped('cet', ['cat']).correct).toBe(false)
    expect(checkTyped('cat', ['cat']).correct).toBe(true)
  })
  it('rejects empty input', () => {
    expect(checkTyped('   ', ['cat']).correct).toBe(false)
  })
  it('handles curly apostrophes in multi-word entries', () => {
    expect(checkTyped("o\u2019clock", ["o'clock"]).correct).toBe(true)
  })
})

describe('buildCloze', () => {
  it('blanks the headword', () => {
    expect(buildCloze('He had to abandon the car.', ['abandon'])).toEqual({
      text: 'He had to _____ the car.',
      answer: 'abandon',
    })
  })
  it('blanks an inflected form and keeps its spelling', () => {
    expect(buildCloze('They abandoned the plan.', ['abandon', 'abandoned'])?.answer).toBe('abandoned')
  })
  it('does not blank a substring of another word', () => {
    expect(buildCloze('The cathedral is old.', ['cat'])).toBeNull()
  })
  it('returns null when no form appears', () => {
    expect(buildCloze('Nothing here.', ['abandon'])).toBeNull()
  })
})
