import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  COOKIE, SESSION_DAYS, createSession, hashPassword, requireUser, verifyPassword,
} from '../auth.js';
import { getDb } from '../db.js';
import { sessions, users } from '../schema.js';
import { isTeacherName } from '../teacher.js';

const credentials = z.object({
  username: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9_.-]+$/),
  password: z.string().min(6).max(128),
  displayName: z.string().trim().max(40).optional(),
});

const loginBody = z.object({ username: z.string().trim(), password: z.string() });

const settingsBody = z.object({
  dailyNewLimit: z.number().int().min(0).max(100).optional(),
  displayName: z.string().trim().max(40).nullable().optional(),
  password: z.string().min(6).max(128).optional(),
});

const cookieOpts = (req: { protocol: string }) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: req.protocol === 'https',
  path: '/',
  maxAge: SESSION_DAYS * 86_400,
});

const publicUser = (u: typeof users.$inferSelect) => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  dailyNewLimit: u.dailyNewLimit,
  isTeacher: isTeacherName(u.username),
});

export async function authRoutes(app: FastifyInstance) {
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  app.post('/auth/register', strict, async (req, reply) => {
    const body = credentials.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_body' });
    const db = getDb();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.data.username));
    if (existing) return reply.code(409).send({ error: 'username_taken' });
    const [user] = await db
      .insert(users)
      .values({
        username: body.data.username,
        passwordHash: await hashPassword(body.data.password),
        displayName: body.data.displayName || null,
      })
      .returning();
    const s = await createSession(user.id);
    reply.setCookie(COOKIE, s.id, cookieOpts(req));
    return { user: publicUser(user) };
  });

  app.post('/auth/login', strict, async (req, reply) => {
    const body = loginBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_body' });
    const [user] = await getDb().select().from(users).where(eq(users.username, body.data.username));
    if (!user || !(await verifyPassword(user.passwordHash, body.data.password))) {
      return reply.code(401).send({ error: 'invalid_credentials' });
    }
    const s = await createSession(user.id);
    reply.setCookie(COOKIE, s.id, cookieOpts(req));
    return { user: publicUser(user) };
  });

  app.post('/auth/logout', async (req, reply) => {
    const sid = req.cookies[COOKIE];
    if (sid) await getDb().delete(sessions).where(eq(sessions.id, sid));
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.register(async (authed) => {
    authed.addHook('preHandler', requireUser);

    authed.get('/me', async (req) => {
      const [user] = await getDb().select().from(users).where(eq(users.id, req.userId));
      return { user: publicUser(user) };
    });

    authed.patch('/settings', async (req, reply) => {
      const body = settingsBody.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid_body' });
      const patch: Partial<typeof users.$inferInsert> = {};
      if (body.data.dailyNewLimit !== undefined) patch.dailyNewLimit = body.data.dailyNewLimit;
      if (body.data.displayName !== undefined) patch.displayName = body.data.displayName || null;
      if (body.data.password) patch.passwordHash = await hashPassword(body.data.password);
      if (Object.keys(patch).length === 0) return reply.code(400).send({ error: 'nothing_to_update' });
      const [user] = await getDb().update(users).set(patch).where(eq(users.id, req.userId)).returning();
      return { user: publicUser(user) };
    });
  });
}
