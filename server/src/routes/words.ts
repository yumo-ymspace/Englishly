import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { getDb } from '../db.js';
import { progress, reviews, words } from '../schema.js';

const listQuery = z.object({
  state: z.enum(['new', 'learning', 'review', 'relearning', 'learnt', 'leech']).optional(),
  q: z.string().trim().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function wordRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser);

  app.get('/words', async (req, reply) => {
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_query' });
    const { state, q, limit, offset } = parsed.data;

    const conds: SQL[] = [];
    if (state === 'new') conds.push(isNull(progress.wordId));
    else if (state === 'learnt') conds.push(sql`${progress.learntAt} is not null`);
    else if (state === 'leech') conds.push(eq(progress.isLeech, true));
    else if (state) conds.push(eq(progress.state, state));
    if (q) {
      const like = `%${q.replace(/[%_]/g, '')}%`;
      conds.push(or(ilike(words.headword, like), ilike(words.meaningZh, like))!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const join = and(eq(progress.wordId, words.id), eq(progress.userId, req.userId));

    const db = getDb();
    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: words.id,
          headword: words.headword,
          pos: words.pos,
          meaningZh: words.meaningZh,
          tier: words.tier,
          state: sql<string>`coalesce(${progress.state}::text, 'new')`,
          dueAt: progress.dueAt,
          lapses: progress.lapses,
          isLeech: sql<boolean>`coalesce(${progress.isLeech}, false)`,
          learntAt: progress.learntAt,
        })
        .from(words)
        .leftJoin(progress, join)
        .where(where)
        .orderBy(asc(words.headword))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(words)
        .leftJoin(progress, join)
        .where(where),
    ]);

    return { total, words: rows };
  });

  app.get('/words/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'invalid_id' });
    const db = getDb();
    const [[word], [p], history] = await Promise.all([
      db.select().from(words).where(eq(words.id, id)),
      db
        .select()
        .from(progress)
        .where(and(eq(progress.userId, req.userId), eq(progress.wordId, id))),
      db
        .select({
          reviewedAt: reviews.reviewedAt,
          questionType: reviews.questionType,
          correct: reviews.correct,
          responseMs: reviews.responseMs,
          stateBefore: reviews.stateBefore,
        })
        .from(reviews)
        .where(and(eq(reviews.userId, req.userId), eq(reviews.wordId, id)))
        .orderBy(desc(reviews.reviewedAt))
        .limit(100),
    ]);
    if (!word) return reply.code(404).send({ error: 'not_found' });

    const timed = history.filter((h) => h.responseMs != null);
    const avgResponseMs = timed.length
      ? Math.round(timed.reduce((s, h) => s + h.responseMs!, 0) / timed.length)
      : null;
    const daysToLearn =
      p?.firstSeenAt && p.learntAt
        ? Math.round((p.learntAt.getTime() - p.firstSeenAt.getTime()) / 86_400_000)
        : null;

    return { word, progress: p ?? null, history, avgResponseMs, daysToLearn };
  });
}
