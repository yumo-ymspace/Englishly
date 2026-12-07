import {
  JUDGE_RELATIONS, JUDGE_TIMEOUT_MS, MIN_CONFIDENCE, findRelation,
  type Judge, type JudgeInput, type JudgeVerdict,
} from './judge.js';

// Jev (System One) is a decision model: you send a state plus typed questions and it
// returns a choice and a calibrated confidence, not prose. That is a better fit for
// "which of five relations is this answer" than a chat completion.
//
// Body shape is from the published OpenAPI document at GET /openapi.json:
//   { model, state, questions: { <id>: { type: 'choice', criteria: { <name>: <when it applies> } } } }
// The answer comes back as { answers: { <id>: { choice, confidence, probabilities } } }.
// Any shape mismatch returns null and grading falls back to rules - it never marks a
// learner wrong because of a bad response.

export interface JevOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Called when a call fails, so a wrong URL or key is visible instead of silent. */
  onError?: (info: { status?: number; detail?: string }) => void;
}

const DEFAULT_URL = 'https://api.typesafe.ai/v1/systemone';
const DEFAULT_MODEL = 'jev-latest';

/** Doubles as the choice names and as the description of when each one applies. */
const CRITERIA: Record<(typeof JUDGE_RELATIONS)[number], string> = {
  same: 'the target word itself, or its accepted alternative spelling',
  inflection: 'an inflected form of the target word (plural, past tense, comparative...)',
  synonym: 'a different word that genuinely means the same thing in this sense',
  different_sense: 'the same headword used in a sense that does not match the gloss',
  wrong: 'not the target and not a synonym of it',
};

export function jevJudge(opts: JevOptions): Judge {
  const baseUrl = (opts.baseUrl ?? DEFAULT_URL).trim();
  const model = (opts.model ?? DEFAULT_MODEL).trim();
  const doFetch = opts.fetchImpl ?? fetch;

  return {
    name: 'jev',
    async classify(input: JudgeInput): Promise<JudgeVerdict | null> {
      const body = {
        model,
        state: {
          target: input.target,
          part_of_speech: input.pos,
          chinese_gloss: input.gloss,
          exercise: input.exercise,
          learner_answer: input.answer,
        },
        questions: {
          relation: {
            type: 'choice',
            instructions: 'What is the relation between the learner answer and the target word?',
            criteria: CRITERIA,
          },
        },
      };

      let json: unknown;
      try {
        const res = await doFetch(baseUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${opts.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(opts.timeoutMs ?? JUDGE_TIMEOUT_MS),
        });
        if (!res.ok) {
          opts.onError?.({ status: res.status, detail: await res.text().catch(() => '') });
          return null;
        }
        json = await res.json();
      } catch (error) {
        opts.onError?.({ detail: String(error) });
        return null;
      }

      const found = findRelation(json);
      if (!found) {
        opts.onError?.({ detail: 'unrecognised response body' });
        return null;
      }
      const confidence = found.confidence ?? 0.8;
      if (confidence < MIN_CONFIDENCE) return null;
      return { relation: found.relation, confidence, source: 'jev' };
    },
  };
}
