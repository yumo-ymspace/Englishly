import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { cachedTtsAudio } from '../tts.js';

const ttsQuery = z.object({
  text: z.string().trim().min(1).max(200),
  lang: z.enum(['en-GB', 'en-US']).optional(),
});

interface TtsDeps {
  fetchImpl?: typeof fetch;
  // Overridable only so tests can register the route without a database;
  // production always uses requireUser, like every other study route.
  preHandler?: (req: FastifyRequest) => Promise<unknown>;
}

/**
 * Pronunciation audio for browsers that have no usable system voice (in-app
 * WebViews expose no speechSynthesis at all, and Chrome's Google voices need
 * google.com, which mainland-China browsers cannot reach). The synthesis
 * happens here and the audio is served from this origin, through the same
 * /api path the rest of the app already uses, so it works wherever the app
 * itself loads. Authenticated like the rest of the app: this must not become
 * a free public TTS proxy.
 */
export async function ttsRoutes(app: FastifyInstance, deps: TtsDeps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  app.addHook('preHandler', deps.preHandler ?? requireUser);

  app.get(
    '/tts',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const query = ttsQuery.safeParse(req.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid_query' });
      const accent = query.data.lang === 'en-US' ? 'US' : 'GB';
      const result = await cachedTtsAudio(query.data.text, accent, fetchImpl);
      if (!result) return reply.code(502).send({ error: 'tts_unavailable' });
      // Deterministic per text+accent, so the browser may keep it for a day;
      // a study session replays the same words constantly.
      return reply
        .header('Content-Type', result.contentType)
        .header('Cache-Control', 'private, max-age=86400')
        .send(result.audio);
    },
  );
}
