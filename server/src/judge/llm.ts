import {
  JUDGE_RELATIONS, JUDGE_TIMEOUT_MS, MIN_CONFIDENCE, isRelation,
  type Judge, type JudgeInput, type JudgeVerdict,
} from './judge.js';

// Any OpenAI-compatible chat endpoint: Grok (api.x.ai), Groq, or anything else that
// speaks /chat/completions. Used as the fallback judge, and the only option for
// free-form answers where an explanation is worth the extra latency.
//
// response_format is deliberately not sent — not every provider accepts it — so the
// model is asked for JSON and the first JSON object in the reply is extracted.

export interface LlmOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_URL = 'https://api.x.ai/v1';
const DEFAULT_MODEL = 'grok-4-fast-non-reasoning';

const SYSTEM = `You grade English vocabulary answers for a Chinese high-school learner.
You reply with a single JSON object and nothing else.

Choose exactly one relation:
- "same": the answer is the target word, or an accepted alternative spelling of it.
- "inflection": the answer is an inflected form of the target (plural, past tense, -ing, comparative...).
- "synonym": the answer is a DIFFERENT English word or phrase that genuinely means the same thing as the gloss.
- "different_sense": the answer is the target word used in a meaning that does not match the gloss.
- "wrong": anything else, including answers in Chinese, unrelated words, and nonsense.

Reply as {"relation":"<one of the five>","confidence":<0..1>,"note":"<short reason>"}.
Be strict about "same": a misspelling by one letter is "same", two or more letters is "wrong".`;

function buildMessages(input: JudgeInput): Array<{ role: string; content: string }> {
  return [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: JSON.stringify({
        target: input.target,
        part_of_speech: input.pos,
        chinese_gloss: input.gloss,
        exercise: input.exercise,
        learner_answer: input.answer,
        allowed_relations: JUDGE_RELATIONS,
      }),
    },
  ];
}

/** Pulls the first JSON object out of a reply that may be fenced or padded. */
export function extractJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (escaped) { escaped = false; continue; }
    if (c === '\\') { escaped = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(start, i + 1));
          return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function llmJudge(opts: LlmOptions): Judge {
  const baseUrl = (opts.baseUrl ?? DEFAULT_URL).replace(/\/+$/, '');
  const model = (opts.model ?? DEFAULT_MODEL).trim();
  const doFetch = opts.fetchImpl ?? fetch;

  return {
    name: 'llm',
    async classify(input: JudgeInput): Promise<JudgeVerdict | null> {
      let json: unknown;
      try {
        const res = await doFetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${opts.apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: 120,
            messages: buildMessages(input),
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? JUDGE_TIMEOUT_MS),
        });
        if (!res.ok) return null;
        json = await res.json();
      } catch {
        return null;
      }

      const content = readContent(json);
      if (!content) return null;
      const parsed = extractJson(content);
      if (!parsed) return null;

      const relation = parsed.relation;
      if (!isRelation(relation)) return null;

      const raw = parsed.confidence;
      const confidence = typeof raw === 'number' && Number.isFinite(raw) ? (raw > 1 ? raw / 100 : raw) : 0.75;
      if (confidence < MIN_CONFIDENCE) return null;
      return { relation, confidence, source: 'llm' };
    },
  };
}

function readContent(json: unknown): string | null {
  if (!json || typeof json !== 'object') return null;
  const choices = (json as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  const content = first?.message?.content;
  return typeof content === 'string' ? content : null;
}
