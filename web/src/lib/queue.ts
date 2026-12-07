import { shuffle } from './text'

/** A normal session's worth of review questions. */
export const ROUND_SIZE = 40

/**
 * The questions for one session.
 *
 * Review words fill a normal round, and the day's new words are added on top rather
 * than competing for those slots. They used to be appended and then cut off by the
 * round cap, so a heavy review backlog silently meant a day with no new words at all -
 * the one thing the daily limit exists to prevent.
 */
export function buildRound<T>(
  due: T[],
  fresh: T[],
  dueLimit = ROUND_SIZE,
  rand: () => number = Math.random,
): T[] {
  return shuffle([...due.slice(0, dueLimit), ...fresh], rand)
}
