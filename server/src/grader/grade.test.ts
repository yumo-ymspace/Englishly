import { describe, expect, it } from 'vitest';
import type { Judge, JudgeInput, JudgeVerdict } from '../judge/judge.js';
import { clozeAnswer, editDistance, gradeAnswer, nearMatch, normalize, type GradeWord } from './grade.js';

const base: GradeWord = {
  headword: 'abandon',
  pos: 'v',
  meaningZh: 'v. 放弃\n遗弃',
  altForms: null,
  inflections: 'abandoned|abandons|abandoning',
  exampleEn: 'He had to abandon the car.',
};

const word = (over: Partial<GradeWord> = {}): GradeWord => ({ ...base, ...over });

function judgeReturning(verdict: JudgeVerdict | null): Judge {
  return { name: 'fake', classify: async () => verdict };
}

describe('normalize', () => {
  it('lowercases, trims and collapses whitespace', () => {
    expect(normalize('  Give   UP ')).toBe('give up');
  });
  it('unifies curly apostrophes and hyphens', () => {
    expect(normalize('o\u2019clock')).toBe("o'clock");
    expect(normalize('give-up')).toBe('give up');
    expect(normalize('well\u2014known')).toBe('well known');
  });
  it('drops trailing punctuation', () => {
    expect(normalize('give up.')).toBe('give up');
    expect(normalize('"give up"')).toBe('give up');
  });
});

describe('editDistance', () => {
  it('counts single edits', () => {
    expect(editDistance('abandon', 'abandn')).toBe(1);
    expect(editDistance('abandon', 'abadnon')).toBe(2);
  });
});

describe('nearMatch', () => {
  it('tolerates one edit per token of four or more letters', () => {
    expect(nearMatch('abandn', 'abandon')).toBe(true);
    expect(nearMatch('gvve up', 'give up')).toBe(true);
  });
  it('rejects short words and changed token counts', () => {
    expect(nearMatch('cat', 'cet')).toBe(false);
    expect(nearMatch('give', 'give up')).toBe(false);
  });
  it('is not a match when the strings are identical', () => {
    expect(nearMatch('abandon', 'abandon')).toBe(false);
  });
});

describe('clozeAnswer', () => {
  it('finds the inflected form used in the sentence', () => {
    expect(clozeAnswer('They abandoned the plan.', ['abandon', 'abandoned'])).toBe('abandoned');
  });
  it('returns null when no form appears', () => {
    expect(clozeAnswer('Nothing here.', ['abandon'])).toBeNull();
  });
});

describe('gradeAnswer', () => {
  it('accepts the headword', async () => {
    const r = await gradeAnswer(word(), 'abandon');
    expect(r).toMatchObject({ correct: true, credited: true, hinted: false, verdict: 'same', source: 'rules' });
  });

  it('accepts an alternative form', async () => {
    const r = await gradeAnswer(word({ altForms: 'partment|part with' }), 'part with');
    expect(r.verdict).toBe('same');
    expect(r.credited).toBe(true);
  });

  it('accepts an inflected form but says so', async () => {
    const r = await gradeAnswer(word(), 'abandoned');
    expect(r).toMatchObject({ correct: true, credited: true, verdict: 'inflection' });
    expect(r.note).toContain('词形');
  });

  it('tolerates a one-letter typo', async () => {
    const r = await gradeAnswer(word(), 'abandn');
    expect(r).toMatchObject({ correct: true, credited: true, verdict: 'typo' });
  });

  it('rejects two-letter typos', async () => {
    const r = await gradeAnswer(word(), 'abadnon');
    expect(r).toMatchObject({ correct: false, credited: false, verdict: 'wrong' });
  });

  it('accepts a sibling word as a synonym without crediting it', async () => {
    const r = await gradeAnswer(word(), 'quit', { siblings: ['quit', 'desert'] });
    expect(r).toMatchObject({ correct: true, credited: false, hinted: true, verdict: 'synonym' });
    expect(r.note).toContain('abandon');
  });

  it('accepts a multi-word synonym', async () => {
    const r = await gradeAnswer(word(), 'give up', { siblings: ['give up'] });
    expect(r.verdict).toBe('synonym');
    expect(r.correct).toBe(true);
  });

  it('treats a hinted answer as correct but uncredited', async () => {
    const r = await gradeAnswer(word(), 'abandon', { hintUsed: true });
    expect(r).toMatchObject({ correct: true, credited: false, hinted: true, verdict: 'same' });
  });

  it('rejects Chinese input', async () => {
    const r = await gradeAnswer(word(), '放弃');
    expect(r).toMatchObject({ correct: false, verdict: 'wrong' });
  });

  it('rejects empty input without calling the judge', async () => {
    let called = false;
    const judge: Judge = { name: 'fake', classify: async () => { called = true; return null; } };
    const r = await gradeAnswer(word(), '   ', { judge });
    expect(r.verdict).toBe('wrong');
    expect(called).toBe(false);
  });

  it('asks the judge when the rules cannot decide', async () => {
    const seen: JudgeInput[] = [];
    const judge: Judge = {
      name: 'fake',
      classify: async (input) => { seen.push(input); return { relation: 'synonym', confidence: 0.9, source: 'llm' }; },
    };
    const r = await gradeAnswer(word(), 'walk away from', { judge });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ target: 'abandon', exercise: 'zh-to-en', answer: 'walk away from' });
    expect(r).toMatchObject({ correct: true, credited: false, verdict: 'synonym', source: 'judge' });
  });

  it('lets the judge confirm a form the rules missed', async () => {
    const abbreviation = word({ headword: 'a.m.', pos: null, altForms: null, inflections: null });
    const r = await gradeAnswer(abbreviation, 'am', {
      judge: judgeReturning({ relation: 'same', confidence: 0.95, source: 'jev' }),
    });
    expect(r).toMatchObject({ credited: true, verdict: 'same', source: 'judge' });
  });

  it('treats an unavailable judge as unverified, not wrong', async () => {
    const r = await gradeAnswer(word(), 'walk away from', { judge: judgeReturning(null) });
    expect(r).toMatchObject({ correct: false, credited: false, verdict: 'unverified' });
  });

  it('treats a throwing judge as unverified', async () => {
    const judge: Judge = { name: 'fake', classify: async () => { throw new Error('offline'); } };
    const r = await gradeAnswer(word(), 'walk away from', { judge });
    expect(r.verdict).toBe('unverified');
  });

  it('honours different_sense from the judge', async () => {
    const r = await gradeAnswer(word(), 'bank', { judge: judgeReturning({ relation: 'different_sense', confidence: 0.9, source: 'llm' }) });
    expect(r).toMatchObject({ correct: false, verdict: 'wrong', source: 'judge' });
  });

  it('does not call the judge when no judge is configured', async () => {
    const r = await gradeAnswer(word(), 'walk away from');
    expect(r).toMatchObject({ verdict: 'wrong', correct: false });
  });

  it('asks for the cloze form when the base form was given', async () => {
    const r = await gradeAnswer(word(), 'abandon', { expectedForm: 'abandoned' });
    expect(r).toMatchObject({ correct: true, credited: false, hinted: true, verdict: 'inflection' });
    expect(r.note).toContain('abandoned');
  });

  it('credits the cloze form itself', async () => {
    const r = await gradeAnswer(word(), 'abandoned', { expectedForm: 'abandoned' });
    expect(r).toMatchObject({ correct: true, credited: true, verdict: 'inflection' });
    expect(r.note).toContain('词形');
  });
});

describe('requeue', () => {
  it('does not requeue a clean correct answer', async () => {
    expect((await gradeAnswer(word(), 'abandon')).requeue).toBe(false);
  });
  it('requeues a hinted answer, a synonym and a miss', async () => {
    expect((await gradeAnswer(word(), 'abandon', { hintUsed: true })).requeue).toBe(true);
    expect((await gradeAnswer(word(), 'quit', { siblings: ['quit'] })).requeue).toBe(true);
    expect((await gradeAnswer(word(), 'run')).requeue).toBe(true);
  });
  it('requeues an unverified answer', async () => {
    const r = await gradeAnswer(word(), 'walk away', { judge: judgeReturning(null) });
    expect(r.requeue).toBe(true);
  });
});

describe('teacher rulings', () => {
  it('accepts a ruled synonym without asking a judge', async () => {
    let called = false;
    const judge: Judge = { name: 'fake', classify: async () => { called = true; return null; } };
    const r = await gradeAnswer(word(), 'walk away from', {
      accepted: [{ text: 'walk away from', relation: 'synonym' }],
      judge,
    });
    expect(r).toMatchObject({ correct: true, credited: false, verdict: 'synonym', source: 'rules' });
    expect(called).toBe(false);
  });

  it('applies a ruled synonym through a typo', async () => {
    const r = await gradeAnswer(word(), 'walk away frome', {
      accepted: [{ text: 'walk away from', relation: 'synonym' }],
    });
    expect(r.verdict).toBe('synonym');
  });

  it('rejects a known-wrong answer', async () => {
    const r = await gradeAnswer(word(), 'run', { accepted: [{ text: 'run', relation: 'wrong' }] });
    expect(r).toMatchObject({ correct: false, verdict: 'wrong', source: 'rules' });
  });

  it('lets a ruling promote a variant to full credit', async () => {
    const r = await gradeAnswer(word(), 'abandon ship', { accepted: [{ text: 'abandon ship', relation: 'same' }] });
    expect(r).toMatchObject({ correct: true, credited: true, verdict: 'same' });
  });

  it('keeps the built-in rules when nothing is ruled', async () => {
    const r = await gradeAnswer(word(), 'abandon', { accepted: [] });
    expect(r.verdict).toBe('same');
  });
});

describe('the inverse exercise (excludeTarget)', () => {
  it('rejects the target word itself with the "excluded" verdict', async () => {
    const r = await gradeAnswer(word(), 'abandon', { excludeTarget: true, siblings: ['quit'] });
    expect(r).toMatchObject({ correct: false, credited: false, verdict: 'excluded', requeue: true });
    expect(r.note).toContain('要排除的词');
  });

  it('rejects inflected forms of the target too', async () => {
    const r = await gradeAnswer(word(), 'abandoned', { excludeTarget: true });
    expect(r.verdict).toBe('excluded');
  });

  it('rejects a typo of the target', async () => {
    const r = await gradeAnswer(word(), 'abandn', { excludeTarget: true, siblings: ['quit'] });
    expect(r.verdict).toBe('excluded');
  });

  it('accepts a sibling, and ends the item instead of requeueing', async () => {
    const r = await gradeAnswer(word(), 'quit', { excludeTarget: true, siblings: ['quit', 'desert'] });
    expect(r).toMatchObject({ correct: true, credited: false, verdict: 'synonym', requeue: false });
  });

  it('accepts what the judge calls a synonym', async () => {
    const r = await gradeAnswer(word(), 'walk away from', {
      excludeTarget: true,
      judge: judgeReturning({ relation: 'synonym', confidence: 0.9, source: 'jev' }),
    });
    expect(r).toMatchObject({ correct: true, requeue: false, source: 'judge' });
  });

  it('treats a judge "same" answer as the excluded word', async () => {
    const r = await gradeAnswer(word(), 'abandon', {
      excludeTarget: true,
      judge: judgeReturning({ relation: 'same', confidence: 0.9, source: 'jev' }),
    });
    expect(r.verdict).toBe('excluded');
  });

  it('still requeues a wrong answer', async () => {
    const r = await gradeAnswer(word(), 'run', { excludeTarget: true, siblings: ['quit'] });
    expect(r).toMatchObject({ correct: false, verdict: 'wrong', requeue: true });
  });
});
