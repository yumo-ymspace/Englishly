import { jevJudge } from './jev.js';
import { llmJudge } from './llm.js';

export const JUDGE_RELATIONS = ['same', 'inflection', 'synonym', 'different_sense', 'wrong'] as const;
export type JudgeRelation = (typeof JUDGE_RELATIONS)[number];

export interface JudgeInput {
  target: string;
  pos: string | null;
  gloss: string;
  answer: string;
  exercise: string;
}

export interface JudgeVerdict {
  relation: JudgeRelation;
  confidence: number;
  source: 'jev' | 'llm';
}

export interface Judge {
  readonly name: string;
  /** Returns null when the provider could not answer; callers must not treat that as "wrong". */
  classify(input: JudgeInput): Promise<JudgeVerdict | null>;
}

/** Below this the verdict is treated as "could not decide" rather than a fail. */
export const MIN_CONFIDENCE = 0.7;
/** A hung provider must never hold up an answer. */
export const JUDGE_TIMEOUT_MS = 1500;

export function isRelation(value: unknown): value is JudgeRelation {
  return typeof value === 'string' && (JUDGE_RELATIONS as readonly string[]).includes(value);
}

/** Finds a choice in a provider response without depending on its exact envelope. */
export function findRelation(node: unknown, depth = 0): { relation: JudgeRelation; confidence: number | null } | null {
  if (depth > 6 || node == null || typeof node !== 'object') return null;
  const record = node as Record<string, unknown>;
  for (const key of ['choice', 'answer', 'value', 'decision', 'selection']) {
    const raw = record[key];
    const candidate = Array.isArray(raw) ? raw[0] : raw;
    if (isRelation(candidate)) {
      const confidence = readConfidence(record);
      return { relation: candidate, confidence };
    }
  }
  for (const value of Object.values(record)) {
    const found = findRelation(value, depth + 1);
    if (found) return found;
  }
  return null;
}

function readConfidence(record: Record<string, unknown>): number | null {
  for (const key of ['confidence', 'probability', 'score', 'weight']) {
    const raw = record[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw > 1 ? raw / 100 : raw;
  }
  return null;
}

/** Memoises verdicts so repeat answers cost nothing and stay consistent. */
export function cachedJudge(inner: Judge, limit = 2000): Judge {
  const store = new Map<string, JudgeVerdict | null>();
  return {
    name: inner.name,
    async classify(input) {
      const key = [input.target, input.exercise, input.answer].join('\u0000').toLowerCase();
      if (store.has(key)) return store.get(key) ?? null;
      const verdict = await inner.classify(input);
      if (store.size >= limit) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.set(key, verdict);
      return verdict;
    },
  };
}

export interface JudgeEnv {
  JUDGE_PROVIDER?: string;
  JEV_API_KEY?: string;
  JEV_BASE_URL?: string;
  JEV_MODEL?: string;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
}

/**
 * Builds the judge from environment variables.
 * Returns null when nothing is configured, in which case typed answers are graded by rules alone.
 */
export function judgeFromEnv(env: JudgeEnv = process.env): Judge | null {
  const provider = (env.JUDGE_PROVIDER ?? '').trim().toLowerCase() ||
    (env.JEV_API_KEY ? 'jev' : env.LLM_API_KEY ? 'llm' : 'off');

  if (provider === 'jev' && env.JEV_API_KEY) {
    // A wrong URL or key would otherwise look identical to "the model was unsure":
    // every call returns null and answers land in the review queue. Say it once.
    let reported = false;
    const report = (info: { status?: number; detail?: string }) => {
      if (reported) return;
      reported = true;
      console.warn(
        `[judge] jev call failed${info.status ? ` (HTTP ${info.status})` : ''}: ` +
          `${(info.detail ?? '').slice(0, 200)} - check JEV_BASE_URL and JEV_API_KEY`,
      );
    };
    return cachedJudge(jevJudge({
      apiKey: env.JEV_API_KEY,
      baseUrl: env.JEV_BASE_URL,
      model: env.JEV_MODEL,
      onError: report,
    }));
  }
  if ((provider === 'llm' || provider === 'grok' || provider === 'groq') && env.LLM_API_KEY) {
    return cachedJudge(llmJudge({
      apiKey: env.LLM_API_KEY,
      baseUrl: env.LLM_BASE_URL,
      model: env.LLM_MODEL,
    }));
  }
  return null;
}
