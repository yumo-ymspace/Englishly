import { describe, expect, it } from 'vitest';
import { cachedJudge, findRelation, isRelation, judgeFromEnv, type Judge, type JudgeInput, type JudgeVerdict } from './judge.js';
import { jevJudge } from './jev.js';
import { extractJson, llmJudge } from './llm.js';

const input: JudgeInput = {
  target: 'abandon',
  pos: 'v',
  gloss: 'v. 放弃',
  answer: 'give up',
  exercise: 'zh-to-en',
};

type FetchInit = Parameters<typeof fetch>[1];

function fakeFetch(body: unknown, init: { status?: number; capture?: (b: RequestInit) => void } = {}) {
  const calls: Array<{ url: string; init: FetchInit }> = [];
  const fn = (async (url: string | URL | Request, reqInit?: RequestInit) => {
    calls.push({ url: String(url), init: reqInit });
    if (init.capture && reqInit) init.capture(reqInit);
    return {
      ok: (init.status ?? 200) < 400,
      status: init.status ?? 200,
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as Response;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe('isRelation', () => {
  it('accepts the five relations and nothing else', () => {
    expect(isRelation('synonym')).toBe(true);
    expect(isRelation('same')).toBe(true);
    expect(isRelation('SYNONYM')).toBe(false);
    expect(isRelation(3)).toBe(false);
  });
});

describe('findRelation', () => {
  it('reads a flat choice envelope', () => {
    expect(findRelation({ choice: 'synonym', confidence: 0.82 })).toEqual({ relation: 'synonym', confidence: 0.82 });
  });
  it('reads a nested answer envelope', () => {
    expect(findRelation({ result: { answers: { relation: { answer: 'inflection' } } } })).toEqual({ relation: 'inflection', confidence: null });
  });
  it('normalises a percentage confidence', () => {
    expect(findRelation({ choice: 'same', confidence: 82 })?.confidence).toBe(0.82);
  });
  it('returns null when no choice is present', () => {
    expect(findRelation({ text: 'I think it is a synonym' })).toBeNull();
    expect(findRelation(null)).toBeNull();
  });
});

describe('jevJudge', () => {
  it('sends a flat state plus a named choice question, and reads the verdict', async () => {
    const { fn, calls } = fakeFetch({
      model: 'jev-1.14.0',
      answers: { relation: { type: 'choice', choice: 'synonym', confidence: 0.9, probabilities: { synonym: 0.9, wrong: 0.1 } } },
    });
    const verdict = await jevJudge({ apiKey: 'k', fetchImpl: fn }).classify(input);
    expect(verdict).toEqual({ relation: 'synonym', confidence: 0.9, source: 'jev' });

    const sent = JSON.parse(String(calls[0]!.init?.body));
    expect(sent.model).toBe('jev-latest');
    expect(sent.state.target).toBe('abandon');
    expect(sent.state.learner_answer).toBe('give up');
    expect(sent.input).toBeUndefined();

    const question = sent.questions.relation;
    expect(question.type).toBe('choice');
    expect(Array.isArray(question.criteria)).toBe(false);
    expect(Object.keys(question.criteria).sort()).toEqual(
      ['different_sense', 'inflection', 'same', 'synonym', 'wrong'],
    );
    expect(typeof question.criteria.synonym).toBe('string');
  });

  it('posts to the documented endpoint and allows an override', async () => {
    const first = fakeFetch({ choice: 'same' });
    await jevJudge({ apiKey: 'k', fetchImpl: first.fn }).classify(input);
    expect(first.calls[0]!.url).toBe('https://api.typesafe.ai/v1/systemone');

    const second = fakeFetch({ choice: 'same' });
    await jevJudge({ apiKey: 'k', baseUrl: 'https://example.test/x', fetchImpl: second.fn }).classify(input);
    expect(second.calls[0]!.url).toBe('https://example.test/x');
  });

  it('reports a failed call instead of failing silently', async () => {
    const seen: Array<{ status?: number; detail?: string }> = [];
    const { fn } = fakeFetch({ detail: 'unauthorised' }, { status: 401 });
    const verdict = await jevJudge({ apiKey: 'k', fetchImpl: fn, onError: (i) => seen.push(i) }).classify(input);
    expect(verdict).toBeNull();
    expect(seen[0]?.status).toBe(401);
    expect(seen[0]?.detail).toContain('unauthorised');
  });

  it('sends the API key as a bearer token', async () => {
    const { fn, calls } = fakeFetch({ choice: 'same' });
    await jevJudge({ apiKey: 'secret', fetchImpl: fn }).classify(input);
    expect((calls[0]!.init?.headers as Record<string, string>).Authorization).toBe('Bearer secret');
  });

  it('returns null on an HTTP error', async () => {
    const { fn } = fakeFetch({}, { status: 500 });
    expect(await jevJudge({ apiKey: 'k', fetchImpl: fn }).classify(input)).toBeNull();
  });

  it('returns null on an unrecognisable body', async () => {
    const { fn } = fakeFetch({ nonsense: true });
    expect(await jevJudge({ apiKey: 'k', fetchImpl: fn }).classify(input)).toBeNull();
  });

  it('returns null when confidence is too low to act on', async () => {
    const { fn } = fakeFetch({ choice: 'synonym', confidence: 0.4 });
    expect(await jevJudge({ apiKey: 'k', fetchImpl: fn }).classify(input)).toBeNull();
  });

  it('returns null on a network failure', async () => {
    const fn = (async () => { throw new Error('boom'); }) as unknown as typeof fetch;
    expect(await jevJudge({ apiKey: 'k', fetchImpl: fn }).classify(input)).toBeNull();
  });
});

describe('extractJson', () => {
  it('finds JSON in a fenced reply', () => {
    expect(extractJson('```json\n{"relation":"same","confidence":0.9}\n```')).toEqual({ relation: 'same', confidence: 0.9 });
  });
  it('ignores braces inside strings', () => {
    expect(extractJson('note {"note":"a } brace","relation":"wrong"}')).toMatchObject({ relation: 'wrong' });
  });
  it('returns null when there is no object', () => {
    expect(extractJson('no json here')).toBeNull();
    expect(extractJson('{broken')).toBeNull();
  });
});

describe('llmJudge', () => {
  const reply = (content: string) => ({ choices: [{ message: { content } }] });

  it('posts to /chat/completions and reads the relation', async () => {
    const { fn, calls } = fakeFetch(reply('{"relation":"synonym","confidence":0.88,"note":"same meaning"}'));
    const verdict = await llmJudge({ apiKey: 'k', baseUrl: 'https://api.x.ai/v1', model: 'm', fetchImpl: fn }).classify(input);
    expect(verdict).toEqual({ relation: 'synonym', confidence: 0.88, source: 'llm' });
    expect(calls[0]!.url).toBe('https://api.x.ai/v1/chat/completions');

    const sent = JSON.parse(String(calls[0]!.init?.body));
    expect(sent.temperature).toBe(0);
    expect(sent.messages[0].role).toBe('system');
    expect(JSON.parse(sent.messages[1].content)).toMatchObject({ target: 'abandon', learner_answer: 'give up' });
  });

  it('strips a trailing slash from the base URL', async () => {
    const { fn, calls } = fakeFetch(reply('{"relation":"same"}'));
    await llmJudge({ apiKey: 'k', baseUrl: 'https://api.groq.com/openai/v1/', fetchImpl: fn }).classify(input);
    expect(calls[0]!.url).toBe('https://api.groq.com/openai/v1/chat/completions');
  });

  it('defaults the confidence when the model omits it', async () => {
    const { fn } = fakeFetch(reply('{"relation":"same"}'));
    expect((await llmJudge({ apiKey: 'k', fetchImpl: fn }).classify(input))?.confidence).toBe(0.75);
  });

  it('returns null for an unknown relation or a malformed reply', async () => {
    const bad = fakeFetch(reply('{"relation":"maybe"}'));
    expect(await llmJudge({ apiKey: 'k', fetchImpl: bad.fn }).classify(input)).toBeNull();

    const prose = fakeFetch(reply('It looks like a synonym to me.'));
    expect(await llmJudge({ apiKey: 'k', fetchImpl: prose.fn }).classify(input)).toBeNull();
  });

  it('returns null when the provider is down', async () => {
    const { fn } = fakeFetch({}, { status: 429 });
    expect(await llmJudge({ apiKey: 'k', fetchImpl: fn }).classify(input)).toBeNull();
  });
});

describe('cachedJudge', () => {
  it('calls the provider once for a repeated answer', async () => {
    let calls = 0;
    const inner: Judge = {
      name: 'fake',
      classify: async () => { calls++; return { relation: 'synonym', confidence: 0.9, source: 'jev' } satisfies JudgeVerdict; },
    };
    const judge = cachedJudge(inner);
    await judge.classify(input);
    await judge.classify({ ...input, answer: 'Give Up' });
    expect(calls).toBe(1);
  });

  it('caches negative results too', async () => {
    let calls = 0;
    const judge = cachedJudge({ name: 'fake', classify: async () => { calls++; return null; } });
    const first = await judge.classify(input);
    const second = await judge.classify(input);
    expect([first, second]).toEqual([null, null]);
    expect(calls).toBe(1);
  });

  it('evicts the oldest entry past the limit', async () => {
    let calls = 0;
    const judge = cachedJudge({ name: 'fake', classify: async () => { calls++; return null; } }, 2);
    await judge.classify({ ...input, answer: 'a' });
    await judge.classify({ ...input, answer: 'b' });
    await judge.classify({ ...input, answer: 'c' });
    await judge.classify({ ...input, answer: 'a' });
    expect(calls).toBe(4);
  });
});

describe('judgeFromEnv', () => {
  it('is off when nothing is configured', () => {
    expect(judgeFromEnv({})).toBeNull();
  });

  it('picks Jev when its key is present', () => {
    expect(judgeFromEnv({ JEV_API_KEY: 'k' })?.name).toBe('jev');
  });

  it('picks the chat provider when only the LLM key is present', () => {
    expect(judgeFromEnv({ LLM_API_KEY: 'k' })?.name).toBe('llm');
  });

  it('respects an explicit provider', () => {
    expect(judgeFromEnv({ JUDGE_PROVIDER: 'llm', LLM_API_KEY: 'k' })?.name).toBe('llm');
    expect(judgeFromEnv({ JUDGE_PROVIDER: 'jev', LLM_API_KEY: 'k' })).toBeNull();
  });

  it('is off when the provider is explicitly disabled', () => {
    expect(judgeFromEnv({ JUDGE_PROVIDER: 'off', JEV_API_KEY: 'k', LLM_API_KEY: 'k' })).toBeNull();
  });
});
