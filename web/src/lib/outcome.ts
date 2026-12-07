/**
 * A verdict that arrives after the learner has already moved on must not touch the
 * question now on screen. Grading is a network round trip, so the reply for item A
 * can land while item B is being shown - and applying it there makes B look answered
 * (highlighting its correct option, disabling its choices) without anyone answering.
 *
 * Every outcome carries the key of the item it belongs to, and a reply is merged only
 * while that item still owns the outcome. Anything else is dropped: the answer is
 * already recorded server-side, so there is nothing left to apply.
 */

export interface KeyedOutcome {
  key: number
}

export function mergeOutcome<T extends KeyedOutcome>(
  current: T | null,
  key: number,
  patch: Partial<T>,
): T | null {
  if (!current || current.key !== key) return current
  return { ...current, ...patch, key }
}
