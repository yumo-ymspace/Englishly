import { fsrs, createEmptyCard, Rating, State, type Card, type Grade } from 'ts-fsrs';

export type WordStateName = 'new' | 'learning' | 'review' | 'relearning';

export interface ProgressSnapshot {
  state: WordStateName;
  stability: number | null;
  difficulty: number | null;
  dueAt: Date | null;
  lastReviewAt: Date | null;
  reps: number;
  lapses: number;
  correctStreak: number;
  distinctDaysCorrect: number;
  totalAttempts: number;
  attemptsToLearn: number | null;
  firstSeenAt: Date | null;
  learntAt: Date | null;
  isLeech: boolean;
}

export interface EngineConfig {
  learntStreak: number;
  learntDays: number;
  learntMaxMs: number;
  relearnStreak: number;
  fastMs: number;
  slowMs: number;
  leechLapses: number;
  missRetryMinutes: number;
  unlearntMaxIntervalDays: number;
  targetRetention: number;
}

export const defaultConfig: EngineConfig = {
  learntStreak: 3,
  learntDays: 2,
  learntMaxMs: 5000,
  relearnStreak: 2,
  fastMs: 2500,
  slowMs: 8000,
  leechLapses: 4,
  missRetryMinutes: 10,
  unlearntMaxIntervalDays: 1,
  targetRetention: 0.9,
};

export const emptyProgress: ProgressSnapshot = {
  state: 'new',
  stability: null,
  difficulty: null,
  dueAt: null,
  lastReviewAt: null,
  reps: 0,
  lapses: 0,
  correctStreak: 0,
  distinctDaysCorrect: 0,
  totalAttempts: 0,
  attemptsToLearn: null,
  firstSeenAt: null,
  learntAt: null,
  isLeech: false,
};

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dayKey(d: Date): string {
  return dayFormatter.format(d);
}

export function chooseRating(correct: boolean, responseMs: number | null, cfg: EngineConfig): Grade {
  if (!correct) return Rating.Again;
  if (responseMs == null) return Rating.Good;
  if (responseMs >= cfg.slowMs) return Rating.Hard;
  if (responseMs <= cfg.fastMs) return Rating.Easy;
  return Rating.Good;
}

function toCard(p: ProgressSnapshot, now: Date): Card {
  if (p.reps === 0 || p.stability == null || p.difficulty == null || !p.lastReviewAt) {
    return createEmptyCard(now);
  }
  const due = p.dueAt ?? now;
  return {
    due,
    stability: p.stability,
    difficulty: p.difficulty,
    scheduled_days: Math.max(0, Math.round((due.getTime() - p.lastReviewAt.getTime()) / 86_400_000)),
    learning_steps: 0,
    reps: p.reps,
    lapses: p.lapses,
    state: State.Review,
    last_review: p.lastReviewAt,
  };
}

export interface AnswerInput {
  correct: boolean;
  responseMs: number | null;
  /**
   * The learner needed a hint (or answered with a synonym instead of the target).
   * Counts as a correct answer, but never advances them toward "learnt" and is
   * scheduled to come back within a day.
   */
  hinted?: boolean;
}

export interface AnswerResult {
  next: ProgressSnapshot;
  stateBefore: WordStateName;
  rating: Grade;
  becameLearnt: boolean;
}

export function applyAnswer(
  prev: ProgressSnapshot,
  answer: AnswerInput,
  now: Date,
  cfg: EngineConfig = defaultConfig,
): AnswerResult {
  const scheduler = fsrs({
    request_retention: cfg.targetRetention,
    enable_short_term: false,
    enable_fuzz: false,
  });

  const rating = chooseRating(answer.correct, answer.responseMs, cfg);
  // A hinted answer still proves recognition, so it earns a rating — but no better than
  // Hard, because recalling it unaided is the thing we are trying to measure.
  const effectiveRating: Grade = answer.hinted && rating > Rating.Hard ? Rating.Hard : rating;
  const { card } = scheduler.next(toCard(prev, now), now, effectiveRating);
  const fullCredit = answer.correct && !answer.hinted;
  const sameDayAsLast = prev.lastReviewAt != null && dayKey(prev.lastReviewAt) === dayKey(now);
  const totalAttempts = prev.totalAttempts + 1;

  let state: WordStateName = prev.state === 'new' ? 'learning' : prev.state;
  let correctStreak = answer.correct
    ? (fullCredit ? prev.correctStreak + 1 : prev.correctStreak)
    : 0;
  let distinctDaysCorrect = prev.distinctDaysCorrect;
  let lapses = prev.lapses;
  let learntAt = prev.learntAt;
  let attemptsToLearn = prev.attemptsToLearn;
  let becameLearnt = false;

  if (!answer.correct) {
    distinctDaysCorrect = 0;
    if (prev.state === 'review' || prev.state === 'relearning') {
      state = 'relearning';
      if (prev.state === 'review') lapses += 1;
    }
  } else if (fullCredit && (prev.correctStreak === 0 || !sameDayAsLast)) {
    distinctDaysCorrect = prev.correctStreak === 0 ? 1 : distinctDaysCorrect + 1;
  }

  if (fullCredit) {
    if (state === 'learning') {
      const fast = answer.responseMs != null && answer.responseMs < cfg.learntMaxMs;
      if (correctStreak >= cfg.learntStreak && distinctDaysCorrect >= cfg.learntDays && fast) {
        state = 'review';
        learntAt = now;
        attemptsToLearn = totalAttempts;
        becameLearnt = true;
      }
    } else if (state === 'relearning' && correctStreak >= cfg.relearnStreak) {
      state = 'review';
    }
  }

  let dueAt = answer.correct
    ? card.due
    : new Date(now.getTime() + cfg.missRetryMinutes * 60_000);
  // Unlearnt words, and anything answered with a hint, come back within a day at the latest.
  if (answer.correct && (state !== 'review' || answer.hinted)) {
    const cap = new Date(now.getTime() + cfg.unlearntMaxIntervalDays * 86_400_000);
    if (dueAt > cap) dueAt = cap;
  }

  return {
    rating: effectiveRating,
    stateBefore: prev.state,
    becameLearnt,
    next: {
      state,
      stability: card.stability,
      difficulty: card.difficulty,
      dueAt,
      lastReviewAt: now,
      reps: prev.reps + 1,
      lapses,
      correctStreak,
      distinctDaysCorrect,
      totalAttempts,
      attemptsToLearn,
      firstSeenAt: prev.firstSeenAt ?? now,
      learntAt,
      isLeech: lapses >= cfg.leechLapses,
    },
  };
}
