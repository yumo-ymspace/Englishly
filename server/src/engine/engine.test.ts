import { describe, expect, it } from 'vitest';
import { applyAnswer, chooseRating, defaultConfig, emptyProgress, type ProgressSnapshot } from './engine.js';

const at = (day: number, hour = 10) => new Date(Date.UTC(2026, 0, day, hour - 8, 0, 0));

function run(steps: Array<{ t: Date; correct: boolean; ms: number }>) {
  let p: ProgressSnapshot = emptyProgress;
  const results = [];
  for (const s of steps) {
    const r = applyAnswer(p, { correct: s.correct, responseMs: s.ms }, s.t);
    results.push(r);
    p = r.next;
  }
  return { p, results };
}

describe('chooseRating', () => {
  it('maps answers to ratings', () => {
    expect(chooseRating(false, 1000, defaultConfig)).toBe(1);
    expect(chooseRating(true, 9000, defaultConfig)).toBe(2);
    expect(chooseRating(true, 4000, defaultConfig)).toBe(3);
    expect(chooseRating(true, 1500, defaultConfig)).toBe(4);
  });
});

describe('learnt rule', () => {
  it('does not learn after three correct answers on one day', () => {
    const { p } = run([
      { t: at(1, 9), correct: true, ms: 2000 },
      { t: at(1, 10), correct: true, ms: 2000 },
      { t: at(1, 11), correct: true, ms: 2000 },
    ]);
    expect(p.state).toBe('learning');
    expect(p.learntAt).toBeNull();
  });

  it('learns after three correct answers across two days', () => {
    const { p, results } = run([
      { t: at(1), correct: true, ms: 2000 },
      { t: at(1, 11), correct: true, ms: 2000 },
      { t: at(2), correct: true, ms: 2000 },
    ]);
    expect(p.state).toBe('review');
    expect(p.attemptsToLearn).toBe(3);
    expect(results[2].becameLearnt).toBe(true);
  });

  it('requires the last answer to be fast', () => {
    const { p } = run([
      { t: at(1), correct: true, ms: 2000 },
      { t: at(1, 11), correct: true, ms: 2000 },
      { t: at(2), correct: true, ms: 7000 },
    ]);
    expect(p.state).toBe('learning');
  });

  it('a miss resets the streak and the day count', () => {
    const { p } = run([
      { t: at(1), correct: true, ms: 2000 },
      { t: at(2), correct: false, ms: 2000 },
      { t: at(3), correct: true, ms: 2000 },
      { t: at(3, 11), correct: true, ms: 2000 },
    ]);
    expect(p.state).toBe('learning');
    expect(p.correctStreak).toBe(2);
  });
});

describe('hinted answers', () => {
  it('does not advance a hint-assisted correct answer toward learnt', () => {
    const { p } = run([
      { t: at(1), correct: true, ms: 2000 },
      { t: at(1, 11), correct: true, ms: 2000 },
      { t: at(2), correct: true, ms: 2000 },
    ]);
    expect(p.state).toBe('review');

    const hinted = applyAnswer(emptyProgress, { correct: true, responseMs: 2000, hinted: true }, at(1));
    expect(hinted.next.state).toBe('learning');
    expect(hinted.next.correctStreak).toBe(0);
    expect(hinted.next.distinctDaysCorrect).toBe(0);
    expect(hinted.next.learntAt).toBeNull();
    expect(hinted.next.reps).toBe(1);
  });

  it('keeps a streak intact but does not grow it', () => {
    const first = applyAnswer(emptyProgress, { correct: true, responseMs: 2000 }, at(1)).next;
    expect(first.correctStreak).toBe(1);
    const second = applyAnswer(first, { correct: true, responseMs: 2000, hinted: true }, at(1, 11)).next;
    expect(second.correctStreak).toBe(1);
    expect(second.distinctDaysCorrect).toBe(1);
  });

  it('caps the rating at Hard and brings the word back within a day', () => {
    const fast = applyAnswer(emptyProgress, { correct: true, responseMs: 1000 }, at(1));
    const hinted = applyAnswer(emptyProgress, { correct: true, responseMs: 1000, hinted: true }, at(1));
    expect(fast.rating).toBe(4);
    expect(hinted.rating).toBe(2);
    expect(hinted.next.dueAt!.getTime() - at(1).getTime()).toBeLessThanOrEqual(86_400_000);
  });

  it('never becomes learnt from hinted answers alone', () => {
    let p = emptyProgress;
    for (let day = 1; day <= 6; day++) {
      p = applyAnswer(p, { correct: true, responseMs: 2000, hinted: true }, at(day)).next;
      p = applyAnswer(p, { correct: true, responseMs: 2000, hinted: true }, at(day, 11)).next;
    }
    expect(p.state).toBe('learning');
    expect(p.learntAt).toBeNull();
  });

  it('still records a lapse for a wrong answer even after hints', () => {
    const learnt = run([
      { t: at(1), correct: true, ms: 2000 },
      { t: at(1, 11), correct: true, ms: 2000 },
      { t: at(2), correct: true, ms: 2000 },
    ]).p;
    const hintedWrong = applyAnswer(learnt, { correct: false, responseMs: 3000, hinted: true }, at(10));
    expect(hintedWrong.next.state).toBe('relearning');
    expect(hintedWrong.next.lapses).toBe(1);
  });
});

describe('lapses and leeches', () => {
  const learnt = run([
    { t: at(1), correct: true, ms: 2000 },
    { t: at(1, 11), correct: true, ms: 2000 },
    { t: at(2), correct: true, ms: 2000 },
  ]).p;

  it('moves a learnt word to relearning and counts a lapse', () => {
    const r = applyAnswer(learnt, { correct: false, responseMs: 3000 }, at(10));
    expect(r.next.state).toBe('relearning');
    expect(r.next.lapses).toBe(1);
    expect(r.next.dueAt!.getTime() - at(10).getTime()).toBe(defaultConfig.missRetryMinutes * 60_000);
  });

  it('returns to review after consecutive correct answers', () => {
    let p = applyAnswer(learnt, { correct: false, responseMs: 3000 }, at(10)).next;
    p = applyAnswer(p, { correct: true, responseMs: 3000 }, at(10, 11)).next;
    expect(p.state).toBe('relearning');
    p = applyAnswer(p, { correct: true, responseMs: 3000 }, at(11)).next;
    expect(p.state).toBe('review');
  });

  it('flags a leech at four lapses', () => {
    let p = learnt;
    for (let i = 0; i < 4; i++) {
      p = applyAnswer(p, { correct: false, responseMs: 3000 }, at(10 + i * 3)).next;
      p = applyAnswer(p, { correct: true, responseMs: 3000 }, at(11 + i * 3)).next;
      p = applyAnswer(p, { correct: true, responseMs: 3000 }, at(12 + i * 3)).next;
    }
    expect(p.lapses).toBe(4);
    expect(p.isLeech).toBe(true);
  });
});
