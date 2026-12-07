import { describe, expect, it } from 'vitest';
import { applyAnswer, dayKey, emptyProgress, type ProgressSnapshot } from './engine.js';

// Deterministic pseudo-random generator so the simulation is repeatable.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('60-day simulation', () => {
  it('learns words, keeps the daily workload bounded, and forecasts due counts', () => {
    const rand = rng(42);
    const start = Date.UTC(2026, 0, 1, 2, 0, 0);
    const newPerDay = 10;
    const words: ProgressSnapshot[] = Array.from({ length: 600 }, () => emptyProgress);
    let nextNew = 0;
    const dueByDay: number[] = [];

    for (let day = 0; day < 60; day++) {
      const dayStart = start + day * 86_400_000;
      const now = new Date(dayStart);

      const dueIdx: number[] = [];
      for (let i = 0; i < nextNew; i++) {
        const p = words[i];
        if (p.dueAt && p.dueAt.getTime() <= dayStart + 86_400_000 - 1) dueIdx.push(i);
      }
      dueByDay.push(dueIdx.length);

      const todays = [...dueIdx, ...Array.from({ length: newPerDay }, (_, k) => nextNew + k)];
      nextNew += newPerDay;

      let t = dayStart;
      for (const i of todays) {
        const queue = [i];
        let guard = 0;
        while (queue.length && guard++ < 6) {
          const idx = queue.shift()!;
          t += 20_000;
          const when = new Date(t);
          const p = words[idx];
          const recallChance = p.state === 'new' ? 0.6 : p.state === 'learning' ? 0.8 : 0.92;
          const correct = rand() < recallChance;
          const r = applyAnswer(p, { correct, responseMs: correct ? 2500 : 6000 }, when);
          words[idx] = r.next;
          if (!correct) queue.push(idx);
        }
      }
      expect(dayKey(now)).toBeTruthy();
    }

    const learnt = words.filter((w) => w.learntAt).length;
    const started = words.filter((w) => w.reps > 0).length;
    expect(started).toBe(600);
    expect(learnt).toBeGreaterThan(450);

    const attempts = words.filter((w) => w.attemptsToLearn != null).map((w) => w.attemptsToLearn!);
    expect(Math.min(...attempts)).toBeGreaterThanOrEqual(3);

    const late = dueByDay.slice(40);
    expect(Math.max(...late)).toBeLessThan(250);
    expect(dueByDay[0]).toBe(0);
  });
});
