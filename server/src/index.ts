import 'dotenv/config';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import Fastify from 'fastify';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { studyRoutes } from './routes/study.js';
import { ttsRoutes } from './routes/tts.js';
import { statsRoutes } from './routes/stats.js';
import { wordRoutes } from './routes/words.js';

export async function buildApp(options: { serveWeb?: boolean } = {}) {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info' },
    // Behind Vercel's proxy (and Vite's dev proxy) the real client IP and
    // protocol arrive in forwarded headers. Without this, the auth rate
    // limit buckets every visitor together and cookies miss the Secure flag.
    trustProxy: true,
  });
  await app.register(cookie, { secret: process.env.SESSION_SECRET });
  await app.register(rateLimit, { global: false });

  await app.register(
    async (api) => {
      api.get('/health', async (_req, reply) => {
        try {
          await getDb().execute(sql`select 1`);
          return { ok: true, db: true };
        } catch {
          return reply.code(503).send({ ok: false, db: false });
        }
      });
      await api.register(authRoutes);
      await api.register(studyRoutes);
      await api.register(wordRoutes);
      await api.register(ttsRoutes);
      await api.register(statsRoutes);
      await api.register(adminRoutes);
    },
    { prefix: '/api' },
  );

  if (options.serveWeb) {
    const webRoot = fileURLToPath(new URL('../../web/dist/', import.meta.url));
    if (!existsSync(`${webRoot}index.html`)) {
      throw new Error('The website is not built. Run "npm run build" from the repository root.');
    }
    // Loaded lazily: @fastify/static requires the ESM-only content-disposition,
    // which crashes Vercel's CJS loader (ERR_REQUIRE_ESM), and the deployed
    // API never serves static files.
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: webRoot });
    app.setNotFoundHandler((req, reply) => {
      const isApi = req.url === '/api' || req.url.startsWith('/api/');
      if (!isApi && (req.method === 'GET' || req.method === 'HEAD')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'not_found' });
    });
  }

  return app;
}

// Listen unconditionally, matching Vercel's Fastify entrypoint pattern: its
// builder imports this file and bridges listen() to incoming requests, and
// the runtime does not guarantee the VERCEL env var or a main-module argv.
// Nothing imports this module except direct execution, so import = start.
console.log('[boot] building app');
const app = await buildApp({ serveWeb: process.argv.includes('--serve-web') });
// Handler-model loaders unwrap the default export and call it directly with
// (req, res); listen-capture loaders use the listen() call below. Support both.
export default async function handler(
  req: import('node:http').IncomingMessage,
  res: import('node:http').ServerResponse,
) {
  await app.ready();
  app.routing(req, res);
}
const port = Number(process.env.PORT ?? 3001);
// Bind loopback only for direct local runs; when a loader imports this file
// (Vercel), bind all interfaces like Vercel's Fastify docs example.
const isLocalMain = /(^|[\\/])src[\\/]index\.ts$/.test(process.argv[1] ?? '');
const host = isLocalMain ? '127.0.0.1' : '0.0.0.0';
// Intentionally not awaited (as in Vercel's Fastify docs): if the runtime
// intercepts listen() to capture the server, its promise may never resolve,
// and awaiting it here would suspend module evaluation indefinitely — no
// request dispatch, no listening log, 60s invocation timeout.
console.log(`[boot] app built, listening on ${host}:${port}`);
void app.listen({ port, host }).catch((err) => {
  console.error('[boot] listen failed', err);
});
