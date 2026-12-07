import type { Judge, JudgeInput } from '../judge/judge.js';

// 'same'        the target word itself (or an accepted alternative spelling)
// 'inflection'  a form of the target listed in the dictionary
// 'typo'        one edits away from a form of the target
// 'synonym'     a different word that genuinely means the same thing
// 'excluded'    the target word, offered where the task was to avoid it
// 'unverified'  a judge was asked and could not decide (network, timeout, low confidence)
// 'wrong'       none of the above
export type Verdict = 'same' | 'inflection' | 'typo' | 'synonym' | 'excluded' | 'unverified' | 'wrong';

export interface GradeWord {
  headword: string;
  pos: string | null;
  meaningZh: string;
  altForms: string | null;
  inflections: string | null;
  exampleEn: string | null;
}

/** A ruling a teacher has already made about one word's answer. */
export interface AcceptedAnswer {
  text: string;
  relation: 'same' | 'inflection' | 'synonym' | 'wrong';
}

export interface GradeResult {
  /** Whether the learner should see the answer as right. */
  correct: boolean;
  /** Whether it counts in full toward mastery; false for hints and synonyms. */
  credited: boolean;
  /** Whether the answer only counted because a hint was used. */
  hinted: boolean;
  /** Whether the question should come back later in the same round. */
  requeue: boolean;
  verdict: Verdict;
  target: string;
  note: string | null;
  source: 'rules' | 'judge';
  judge: { name: 'jev' | 'llm'; confidence: number } | null;
}

export interface GradeOptions {
  /** Headwords of other words that share a sense with the target. */
  siblings?: string[];
  /** The learner revealed the audio before answering. */
  hintUsed?: boolean;
  judge?: Judge | null;
  exercise?: string;
  /** The exact form a cloze sentence needs, when it is not the headword. */
  expectedForm?: string | null;
  /** Answers a teacher has ruled on, checked before any model call. */
  accepted?: AcceptedAnswer[];
  /** The task was "use a different word", so the target is the wrong answer. */
  excludeTarget?: boolean;
}

export function normalize(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014-]/g, ' ')
    .replace(/^[.,;:!?"']+|[.,;:!?"']+$/g, '')
    .replace(/\s+/g, ' ');
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

export function splitList(s: string | null | undefined): string[] {
  return s ? s.split('|').map((x) => x.trim()).filter(Boolean) : [];
}

// One wrong, missing or extra letter per word of 4+ letters, same word count.
// Multi-word entries get one tolerant token each, which covers "give up" vs "give up.".
export function nearMatch(given: string, target: string): boolean {
  if (given === target) return false;
  const g = given.split(' ');
  const t = target.split(' ');
  if (g.length !== t.length) return false;
  let edits = 0;
  for (let i = 0; i < t.length; i++) {
    const a = g[i]!;
    const b = t[i]!;
    if (a === b) continue;
    if (Math.min(a.length, b.length) < 4) return false;
    const d = editDistance(a, b);
    if (d > 1) return false;
    edits += d;
  }
  return edits > 0;
}

/** The exact form a cloze sentence blanks out, so the answer can be graded server-side. */
export function clozeAnswer(example: string, forms: string[]): string | null {
  const unique = [...new Set(forms.map((f) => f.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const form of unique) {
    const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z])(${escaped})(?![A-Za-z])`, 'i');
    const match = re.exec(example);
    if (match?.[1]) return match[1];
  }
  return null;
}

function noteFor(verdict: Verdict, target: string, answer: string): string | null {
  switch (verdict) {
    case 'inflection':
      return '词形和原形不同，这个句子需要的就是这个形式。';
    case 'typo':
      return '拼写有一处小错，这次算对。';
    case 'synonym':
      return `「${answer.trim()}」意思没错，但本题要的是 ${target}。稍后会再考一次 ${target}。`;
    case 'excluded':
      return `这正是本题要排除的词。请换一个意思接近、但不是 ${target} 的英文词。`;
    case 'wrong':
      return `本题要的是 ${target}。`;
    case 'unverified':
      return '暂时没能验证这个答案，不计分，稍后会再出现。';
    default:
      return null;
  }
}

const ERROR_TEXT = /[\u4e00-\u9fff]/;

export async function gradeAnswer(
  word: GradeWord,
  answer: string,
  opts: GradeOptions = {},
): Promise<GradeResult> {
  const target = word.headword;
  const hintUsed = Boolean(opts.hintUsed);
  const excludeTarget = Boolean(opts.excludeTarget);

  function result(verdict: Verdict, source: GradeResult['source'], judge: GradeResult['judge'] = null): GradeResult {
    const fullCredit = verdict === 'same' || verdict === 'inflection' || verdict === 'typo';
    const correct = fullCredit || verdict === 'synonym';
    // The inverse exercise grades meaning, not the target, so a right answer ends the
    // item instead of sending it round again.
    const requeue = correct ? (excludeTarget ? false : !(fullCredit && !hintUsed)) : true;
    const base: GradeResult = {
      correct,
      credited: fullCredit && !hintUsed,
      hinted: hintUsed || verdict === 'synonym',
      requeue,
      verdict,
      target,
      note: noteFor(verdict, target, answer),
      source,
      judge,
    };
    // A cloze sentence needs the form it blanks out, not the base form.
    const expected = opts.expectedForm;
    if (expected && base.credited && !excludeTarget && normalize(answer) !== normalize(expected)) {
      return {
        ...base,
        credited: false,
        hinted: true,
        requeue: true,
        verdict: 'inflection',
        note: `这个句子需要 ${expected}。`,
      };
    }
    return base;
  }

  const given = normalize(answer);
  if (!given) return result('wrong', 'rules');
  // A Chinese answer to an English prompt shows a mix-up, not a spelling problem.
  if (ERROR_TEXT.test(given)) return result('wrong', 'rules');

  const accepted = [target, ...splitList(word.altForms)].map(normalize).filter(Boolean);
  const inflections = splitList(word.inflections).map(normalize).filter(Boolean);
  const forms = [...accepted, ...inflections];

  // A teacher's ruling outranks every rule below it.
  const ruled = (opts.accepted ?? []).find(
    (entry) => normalize(entry.text) === given || nearMatch(given, normalize(entry.text)),
  );
  if (ruled) {
    if (ruled.relation === 'wrong') return result('wrong', 'rules');
    if (excludeTarget && (ruled.relation === 'same' || ruled.relation === 'inflection')) {
      return result('excluded', 'rules');
    }
    return result(ruled.relation, 'rules');
  }

  const isTarget =
    accepted.includes(given) ||
    inflections.includes(given) ||
    forms.some((form) => nearMatch(given, form));
  if (isTarget) {
    if (excludeTarget) return result('excluded', 'rules');
    if (accepted.includes(given)) return result('same', 'rules');
    if (inflections.includes(given)) return result('inflection', 'rules');
    return result('typo', 'rules');
  }

  const siblings = [...new Set((opts.siblings ?? []).map(normalize))]
    .filter((s) => s && s !== normalize(target));
  if (siblings.includes(given) || siblings.some((s) => nearMatch(given, s))) return result('synonym', 'rules');

  if (!opts.judge) return result('wrong', 'rules');

  const input: JudgeInput = {
    target,
    pos: word.pos,
    gloss: word.meaningZh,
    answer: answer.trim(),
    exercise: opts.exercise ?? 'zh-to-en',
  };
  let verdict = null;
  try {
    verdict = await opts.judge.classify(input);
  } catch {
    verdict = null;
  }
  if (!verdict) return result('unverified', 'judge');

  const from: GradeResult['judge'] = { name: verdict.source, confidence: verdict.confidence };
  switch (verdict.relation) {
    case 'same':
      return excludeTarget ? result('excluded', 'judge', from) : result('same', 'judge', from);
    case 'inflection':
      return excludeTarget ? result('excluded', 'judge', from) : result('inflection', 'judge', from);
    case 'synonym':
      return result('synonym', 'judge', from);
    case 'different_sense':
    case 'wrong':
      return result('wrong', 'judge', from);
    default:
      return result('unverified', 'judge');
  }
}
