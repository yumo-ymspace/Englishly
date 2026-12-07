import 'dotenv/config';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { studyRoutes } from './routes/study.js';
import { statsRoutes } from './routes/stats.js';
import { wordRoutes } from './routes/words.js';

export async function buildApp(options: { serveWeb?: boolean } = {}) {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' } });
  await app.register(cookie, { secret: process.env.SESSION_SECRET });
  await app.register(rateLimit, { global: false });

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      await api.register(authRoutes);
      await api.register(studyRoutes);
      await api.register(wordRoutes);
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

if (process.argv[1] && /index\.[tj]s$/.test(process.argv[1])) {
  const app = await buildApp({ serveWeb: process.argv.includes('--serve-web') });
  const port = Number(process.env.PORT ?? 3001);
  await app.listen({ port, host: '127.0.0.1' });
}
