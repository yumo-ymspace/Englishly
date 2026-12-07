import type { QuestionType } from '../api'

/**
 * Which kind of question a word gets.
 *
 * New words are recognition only: asking someone to produce a word they have never
 * seen is a guaranteed miss. That rule is unchanged here, except for one item per set
 * which is always a production question (see forcedIndex) so a set can never be all
 * multiple choice.
 */

export interface TypeInput {
  /** Never shown before, so only recognition is fair. */
  isNew: boolean
  /** A repeat of a word already missed in this round: recognise it again. */
  missed: boolean
  /** This is the set's guaranteed production item. */
  forceTyped: boolean
  hasCloze: boolean
  hasSpeech: boolean
  /** 0-1, supplied so the choice can be tested without stubbing Math.random. */
  roll: number
}

export function pickQuestionType(input: TypeInput): QuestionType {
  const { isNew, missed, forceTyped, hasCloze, hasSpeech, roll } = input
  if (missed) return 'mcq'
  // The context sentence carries the meaning, so it is the fairest way to ask for
  // production; typing from the gloss alone is the fallback.
  if (forceTyped) return hasCloze ? 'cloze' : 'typing'
  if (isNew) return 'mcq'
  const choices: QuestionType[] = ['mcq', 'typing', 'synonym']
  if (hasCloze) choices.push('cloze')
  if (hasSpeech) choices.push('listen')
  return choices[Math.floor(roll * choices.length)] ?? 'mcq'
}

/**
 * Index of the item that carries the set's production question, or -1 for an empty set.
 *
 * A word the learner has already met is preferred, and the last one at that, so the
 * question lands after a warm-up. A set of nothing but new words still gets one: it
 * comes back as a recognition question later in the round after being missed.
 */
export function forcedIndex(words: Array<{ state: string }>): number {
  if (words.length === 0) return -1
  const seen = words.map((w, i) => (w.state !== 'new' ? i : -1)).filter((i) => i >= 0)
  return seen.length > 0 ? seen[seen.length - 1]! : words.length - 1
}
