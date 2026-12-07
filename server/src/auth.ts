import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getDb } from './db.js';
import { sessions } from './schema.js';

export const COOKIE = 'sid';
export const SESSION_DAYS = 30;

declare module 'fastify' {
  interface FastifyRequest {
    userId: number;
  }
}

export const hashPassword = (pw: string) => argon2.hash(pw);
export const verifyPassword = (hash: string, pw: string) => argon2.verify(hash, pw);

export async function createSession(userId: number) {
  const id = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await getDb().insert(sessions).values({ id, userId, expiresAt });
  return { id, expiresAt };
}

export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  const sid = req.cookies[COOKIE];
  if (sid) {
    const [row] = await getDb()
      .select({ userId: sessions.userId })
      .from(sessions)
      .where(and(eq(sessions.id, sid), gt(sessions.expiresAt, new Date())))
      .limit(1);
    if (row) {
      req.userId = row.userId;
      return;
    }
  }
  return reply.code(401).send({ error: 'unauthorized' });
}
