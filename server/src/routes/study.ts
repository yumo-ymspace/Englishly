import { and, asc, eq, isNull, lte, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { getDb } from '../db.js';
import { applyAnswer, emptyProgress, type ProgressSnapshot } from '../engine/engine.js';
import { progress, reviews, users, words } from '../schema.js';

const reviewBody = z.object({
  wordId: z.number().int(),
  questionType: z.enum(['mcq', 'typing', 'cloze', 'listen']),
  correct: z.boolean(),
  responseMs: z.number().int().min(0).max(600_000).nullable().optional(),
});

const placementBody = z.object({ knownWordIds: z.array(z.number().int()).max(3500) });

export async function studyRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser);

  app.get('/queue', async (req) => {
    const db = getDb();
    const now = new Date();
    const [user] = await db.select().from(users).where(eq(users.id, req.userId));

    const due = await db
      .select({ word: words, progress })
      .from(progress)
      .innerJoin(words, eq(words.id, progress.wordId))
      .where(and(eq(progress.userId, req.userId), ne(progress.state, 'new'), lte(progress.dueAt, now)))
      .orderBy(asc(progress.dueAt))
      .limit(300);

    const startOfToday = sql`(date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')`;
    const [{ n: newToday }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(progress)
      .where(and(eq(progress.userId, req.userId), sql`${progress.firstSeenAt} >= ${startOfToday}`));

    const remaining = Math.max(0, user.dailyNewLimit - newToday);
    const fresh = remaining === 0
      ? []
      : await db
          .select({ word: words })
          .from(words)
          .leftJoin(progress, and(eq(progress.wordId, words.id), eq(progress.userId, req.userId)))
          .where(isNull(progress.wordId))
          .orderBy(asc(words.tier), asc(words.id))
          .limit(remaining);

    const pool = await db
      .select({ id: words.id, headword: words.headword, pos: words.pos, meaningZh: words.meaningZh })
      .from(words)
      .orderBy(sql`random()`)
      .limit(300);

    return {
      dueCount: due.length,
      newCount: fresh.length,
      newLimit: user.dailyNewLimit,
      newToday,
      due: due.map((r) => ({ ...r.word, state: r.progress.state, isLeech: r.progress.isLeech })),
      new: fresh.map((r) => ({ ...r.word, state: 'new' as const, isLeech: false })),
      pool,
    };
  });

  app.post('/review', async (req, reply) => {
    const body = reviewBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_body' });
    const { wordId, questionType, correct } = body.data;
    const responseMs = body.data.responseMs ?? null;
    const db = getDb();
    const now = new Date();

    const result = await db.transaction(async (tx) => {
      const [word] = await tx.select({ id: words.id }).from(words).where(eq(words.id, wordId));
      if (!word) return null;
      const [row] = await tx
        .select()
        .from(progress)
        .where(and(eq(progress.userId, req.userId), eq(progress.wordId, wordId)))
        .for('update');
      let prev: ProgressSnapshot = emptyProgress;
      if (row) {
        const { userId: _u, wordId: _w, ...snap } = row;
        prev = snap;
      }
      const r = applyAnswer(prev, { correct, responseMs }, now);
      await tx
        .insert(progress)
        .values({ userId: req.userId, wordId, ...r.next })
        .onConflictDoUpdate({ target: [progress.userId, progress.wordId], set: { ...r.next } });
      await tx.insert(reviews).values({
        userId: req.userId,
        wordId,
        reviewedAt: now,
        questionType,
        correct,
        responseMs,
        stateBefore: r.stateBefore,
        stabilityAfter: r.next.stability,
      });
      return r;
    });

    if (!result) return reply.code(404).send({ error: 'word_not_found' });
    return {
      state: result.next.state,
      dueAt: result.next.dueAt,
      becameLearnt: result.becameLearnt,
      isLeech: result.next.isLeech,
      lapses: result.next.lapses,
    };
  });

  app.get('/placement/words', async (req) => {
    const rows = await getDb()
      .select({ id: words.id, headword: words.headword, pos: words.pos, meaningZh: words.meaningZh })
      .from(words)
      .leftJoin(progress, and(eq(progress.wordId, words.id), eq(progress.userId, req.userId)))
      .where(and(eq(words.tier, 0), isNull(progress.wordId)))
      .orderBy(sql`random()`)
      .limit(40);
    return { words: rows };
  });

  app.post('/placement', async (req, reply) => {
    const body = placementBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_body' });
    if (body.data.knownWordIds.length === 0) return { marked: 0 };
    const now = new Date();
    const due = new Date(now.getTime() + 21 * 86_400_000);
    const rows = body.data.knownWordIds.map((wordId) => ({
      userId: req.userId,
      wordId,
      state: 'review' as const,
      stability: 21,
      difficulty: 5,
      dueAt: due,
      lastReviewAt: now,
      reps: 1,
      correctStreak: 3,
      distinctDaysCorrect: 2,
      totalAttempts: 0,
      firstSeenAt: now,
      learntAt: now,
    }));
    await getDb().insert(progress).values(rows).onConflictDoNothing();
    return { marked: rows.length };
  });
}
