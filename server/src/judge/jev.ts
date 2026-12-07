import {
  JUDGE_RELATIONS, JUDGE_TIMEOUT_MS, MIN_CONFIDENCE, findRelation,
  type Judge, type JudgeInput, type JudgeVerdict,
} from './judge.js';

// Jev (System One) is a decision model: you send a state plus typed questions and it
// returns a choice and a calibrated confidence, not prose. That is a better fit for
// "which of five relations is this answer" than a chat completion.
//
// The request envelope below follows the published shape (state + choice questions).
// If TypeSafe changes it, classify() returns null and grading falls back to rules —
// it never marks a learner wrong because of a shape mismatch.

export interface JevOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_URL = 'https://api.typesafe.ai/api/v1/systemone';
const DEFAULT_MODEL = 'jev-latest';

const DESCRIBE: Record<string, string> = {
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
        input: {
          state: {
            target: input.target,
            part_of_speech: input.pos,
            chinese_gloss: input.gloss,
            exercise: input.exercise,
            learner_answer: input.answer,
            relations: JUDGE_RELATIONS.map((id) => ({ id, meaning: DESCRIBE[id] })),
          },
          questions: [
            {
              id: 'relation',
              type: 'choice',
              prompt: 'What is the relation between the learner answer and the target word?',
              choices: [...JUDGE_RELATIONS],
            },
          ],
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
        if (!res.ok) return null;
        json = await res.json();
      } catch {
        return null;
      }

      const found = findRelation(json);
      if (!found) return null;
      const confidence = found.confidence ?? 0.8;
      if (confidence < MIN_CONFIDENCE) return null;
      return { relation: found.relation, confidence, source: 'jev' };
    },
  };
}
