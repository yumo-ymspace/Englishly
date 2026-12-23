import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyRequest } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { ttsRoutes } from './routes/tts.js';
import { cachedTtsAudio, fetchTtsAudio, googleTtsUrl, resetTtsCache, youdaoTtsUrl } from './tts.js';

const MP3 = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 0x01, 0x02]);

function fakeFetch(handler: (url: string) => ResponseLike) {
  const calls: string[] = [];
  const fn = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return handler(String(url)) as Response;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

interface ResponseLike {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  arrayBuffer: () => Promise<ArrayBuffer>;
}

function audioResponse(body: Uint8Array = MP3, contentType = 'audio/mpeg'): ResponseLike {
  return {
    ok: true,
    status: 200,
    headers: { get: () => contentType },
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
  };
}

function errorResponse(status = 503): ResponseLike {
  return {
    ok: false,
    status,
    headers: { get: () => 'text/html' },
    arrayBuffer: async () => Uint8Array.from([101]).buffer.slice(0) as ArrayBuffer,
  };
}

describe('upstream URLs', () => {
  it('asks Youdao for US type=2 and UK type=1, with the text encoded', () => {
    expect(youdaoTtsUrl('give up', 'US')).toBe('https://dict.youdao.com/dictvoice?audio=give%20up&type=2');
    expect(youdaoTtsUrl('give up', 'GB')).toBe('https://dict.youdao.com/dictvoice?audio=give%20up&type=1');
  });

  it('asks Google Translate for the matching English locale', () => {
    expect(googleTtsUrl('abandon', 'GB')).toContain('tl=en-GB');
    expect(googleTtsUrl('abandon', 'US')).toMatch(/[?&]tl=en$/);
  });
});

describe('fetchTtsAudio', () => {
  it('returns the Youdao audio when it answers', async () => {
    const { fn, calls } = fakeFetch(() => audioResponse());
    const result = await fetchTtsAudio('abandon', 'GB', fn);
    expect(result?.audio).toEqual(Buffer.from(MP3));
    expect(result?.contentType).toBe('audio/mpeg');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('dict.youdao.com');
  });

  it('falls back to Google when Youdao fails', async () => {
    const { fn, calls } = fakeFetch((url) =>
      url.includes('youdao') ? errorResponse() : audioResponse(),
    );
    const result = await fetchTtsAudio('abandon', 'US', fn);
    expect(result?.audio).toEqual(Buffer.from(MP3));
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('translate.google.com');
  });

  it('falls back to Google when Youdao throws', async () => {
    const fn = (async (url: string | URL | Request) => {
      if (String(url).includes('youdao')) throw new Error('unreachable');
      return audioResponse() as unknown as Response;
    }) as unknown as typeof fetch;
    const result = await fetchTtsAudio('abandon', 'GB', fn);
    expect(result?.audio).toEqual(Buffer.from(MP3));
  });

  it('skips an upstream that answers with a non-audio body', async () => {
    const { fn } = fakeFetch((url) =>
      url.includes('youdao')
        ? { ...audioResponse(), headers: { get: () => 'text/html' } }
        : audioResponse(),
    );
    const result = await fetchTtsAudio('abandon', 'GB', fn);
    expect(result?.audio).toEqual(Buffer.from(MP3));
  });

  it('returns null when every upstream fails', async () => {
    const { fn, calls } = fakeFetch(() => errorResponse());
    expect(await fetchTtsAudio('abandon', 'GB', fn)).toBeNull();
    expect(calls).toHaveLength(2);
  });
});

describe('cachedTtsAudio', () => {
  beforeEach(() => resetTtsCache());

  it('synthesises a repeated word only once', async () => {
    const { fn, calls } = fakeFetch(() => audioResponse());
    await cachedTtsAudio('Abandon', 'GB', fn);
    await cachedTtsAudio('abandon', 'GB', fn);
    expect(calls).toHaveLength(1);
  });

  it('does not cache failures', async () => {
    const { fn, calls } = fakeFetch(() => errorResponse());
    await cachedTtsAudio('abandon', 'GB', fn);
    await cachedTtsAudio('abandon', 'GB', fn);
    expect(calls).toHaveLength(4);
  });
});

describe('GET /tts route', () => {
  async function buildTestApp(fetchImpl: typeof fetch) {
    const app = Fastify({ logger: false });
    await app.register(cookie, { secret: 'test-secret' });
    await app.register(rateLimit, { global: false });
    await app.register(async (api) => {
      // Same prefix as production; the hook above stands in for requireUser,
      // which would need a database session.
      await api.register(ttsRoutes, { fetchImpl, preHandler: async (req: FastifyRequest) => { req.userId = 1; } });
    }, { prefix: '/api' });
    return app;
  }

  beforeEach(() => resetTtsCache());

  it('serves audio for a word, without touching upstream again for a repeat', async () => {
    const { fn, calls } = fakeFetch(() => audioResponse());
    const app = await buildTestApp(fn);
    const first = await app.inject({ url: '/api/tts?text=abandon&lang=en-GB' });
    expect(first.statusCode).toBe(200);
    expect(first.headers['content-type']).toContain('audio/mpeg');
    expect(first.headers['cache-control']).toContain('max-age=86400');
    expect(Buffer.from(first.rawPayload)).toEqual(Buffer.from(MP3));

    const second = await app.inject({ url: '/api/tts?text=abandon' });
    expect(second.statusCode).toBe(200);
    expect(calls).toHaveLength(1);
    await app.close();
  });

  it('rejects missing or overlong text', async () => {
    const { fn } = fakeFetch(() => audioResponse());
    const app = await buildTestApp(fn);
    expect((await app.inject({ url: '/api/tts' })).statusCode).toBe(400);
    expect((await app.inject({ url: `/api/tts?text=${'a'.repeat(201)}` })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/tts?text=abandon&lang=fr-FR' })).statusCode).toBe(400);
    await app.close();
  });

  it('answers 502 when no upstream can synthesise the text', async () => {
    const { fn } = fakeFetch(() => errorResponse());
    const app = await buildTestApp(fn);
    const res = await app.inject({ url: '/api/tts?text=abandon' });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: 'tts_unavailable' });
    await app.close();
  });
});
