import { describe, expect, it } from 'vitest'
import { mergeOutcome, type KeyedOutcome } from './outcome'

interface Outcome extends KeyedOutcome {
  correct: boolean
  credited: boolean
  requeue: boolean
  relation: string
  note: string | null
  chosenId?: number
  learnt: boolean
}

const shown: Outcome = {
  key: 7,
  correct: true,
  credited: true,
  requeue: false,
  relation: 'same',
  note: null,
  chosenId: 42,
  learnt: false,
}

describe('mergeOutcome', () => {
  it('applies a verdict to the question it answers', () => {
    const merged = mergeOutcome(shown, 7, { credited: false, relation: 'synonym', note: '换个说法' })
    expect(merged).toMatchObject({ key: 7, correct: true, credited: false, relation: 'synonym', note: '换个说法' })
  })

  it('keeps the choice the learner made', () => {
    expect(mergeOutcome(shown, 7, { correct: false, requeue: true })?.chosenId).toBe(42)
  })

  it('ignores a verdict for a question that is no longer on screen', () => {
    // The learner pressed 下一个 while the answer was still being graded.
    const merged = mergeOutcome(shown, 8, { correct: false, requeue: true })
    expect(merged).toBe(shown)
    expect(merged?.correct).toBe(true)
  })

  it('does not resurrect feedback after the question was dismissed', () => {
    // Advancing clears the outcome, so the late reply has nothing to attach to.
    expect(mergeOutcome<Outcome>(null, 7, { correct: true })).toBeNull()
  })

  it('cannot be retargeted by a patch that carries another key', () => {
    const merged = mergeOutcome(shown, 7, { key: 99, relation: 'wrong' } as Partial<Outcome>)
    expect(merged?.key).toBe(7)
  })

  it('never mutates the outcome it was given', () => {
    const before = JSON.stringify(shown)
    mergeOutcome(shown, 7, { correct: false, note: 'changed' })
    expect(JSON.stringify(shown)).toBe(before)
  })
})
