import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { requireUser } from '../auth.js';
import { getDb } from '../db.js';
import { dayKey } from '../engine/engine.js';
import { progress, reviews, words } from '../schema.js';

const reviewDay = sql<string>`to_char(${reviews.reviewedAt} at time zone 'Asia/Shanghai', 'YYYY-MM-DD')`;

export function computeStreak(days: string[], today: string): number {
  const set = new Set(days);
  const d = new Date(`${today}T00:00:00Z`);
  const fmt = (x: Date) => x.toISOString().slice(0, 10);
  if (!set.has(fmt(d))) d.setUTCDate(d.getUTCDate() - 1);
  let streak = 0;
  while (set.has(fmt(d))) {
    streak++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return streak;
}

export async function statsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser);

  app.get('/stats/summary', async (req) => {
    const db = getDb();
    const uid = req.userId;
    const now = new Date();

    // Independent aggregates: run together rather than one round trip after another.
    const [[{ total }], [p], [r], dayRows] = await Promise.all([
      db.select({ total: sql<number>`count(*)::int` }).from(words),
      db
        .select({
          learnt: sql<number>`count(*) filter (where ${progress.learntAt} is not null)::int`,
          started: sql<number>`count(*)::int`,
          leeches: sql<number>`count(*) filter (where ${progress.isLeech})::int`,
          dueNow: sql<number>`count(*) filter (where ${progress.state} <> 'new' and ${progress.dueAt} <= now())::int`,
          avgAttempts: sql<number | null>`avg(${progress.attemptsToLearn})::float`,
          learntLast14: sql<number>`count(*) filter (where ${progress.learntAt} > now() - interval '14 days' and ${progress.attemptsToLearn} is not null)::int`,
        })
        .from(progress)
        .where(eq(progress.userId, uid)),
      db
        .select({
          total: sql<number>`count(*)::int`,
          correct: sql<number>`count(*) filter (where ${reviews.correct})::int`,
        })
        .from(reviews)
        .where(eq(reviews.userId, uid)),
      db
        .selectDistinct({ day: reviewDay })
        .from(reviews)
        .where(eq(reviews.userId, uid)),
    ]);
    const streak = computeStreak(dayRows.map((x) => x.day), dayKey(now));

    const remaining = Math.max(0, total - p.learnt);
    const pace = p.learntLast14 / 14;
    const projectedFinish = pace > 0 && remaining > 0
      ? new Date(now.getTime() + (remaining / pace) * 86_400_000).toISOString()
      : null;

    return {
      totalWords: total,
      learnt: p.learnt,
      started: p.started,
      leeches: p.leeches,
      dueNow: p.dueNow,
      avgAttemptsToLearn: p.avgAttempts,
      reviewsTotal: r.total,
      retention: r.total ? r.correct / r.total : null,
      streak,
      pacePerDay: pace,
      projectedFinish,
    };
  });

  app.get('/stats/daily', async (req) => {
    const db = getDb();
    const uid = req.userId;
    const learntDay = sql<string>`to_char(${progress.learntAt} at time zone 'Asia/Shanghai', 'YYYY-MM-DD')`;
    const [rows, learntRows] = await Promise.all([
      db
        .select({
          day: reviewDay,
          reviews: sql<number>`count(*)::int`,
          correct: sql<number>`count(*) filter (where ${reviews.correct})::int`,
          minutes: sql<number>`coalesce(sum(least(${reviews.responseMs}, 60000)), 0) / 60000.0`,
        })
        .from(reviews)
        .where(and(eq(reviews.userId, uid), sql`${reviews.reviewedAt} > now() - interval '120 days'`))
        .groupBy(reviewDay)
        .orderBy(reviewDay),
      db
        .select({ day: learntDay, n: sql<number>`count(*)::int` })
        .from(progress)
        .where(and(eq(progress.userId, uid), sql`${progress.attemptsToLearn} is not null`))
        .groupBy(learntDay),
    ]);
    const learntMap = new Map(learntRows.map((x) => [x.day, x.n]));

    return {
      days: rows.map((x) => ({
        day: x.day,
        reviews: x.reviews,
        accuracy: x.reviews ? x.correct / x.reviews : null,
        minutes: Math.round(Number(x.minutes) * 10) / 10,
        newLearnt: learntMap.get(x.day) ?? 0,
      })),
    };
  });

  app.get('/stats/forecast', async (req) => {
    const dueDay = sql<string>`to_char(greatest(${progress.dueAt}, now()) at time zone 'Asia/Shanghai', 'YYYY-MM-DD')`;
    const rows = await getDb()
      .select({ day: dueDay, n: sql<number>`count(*)::int` })
      .from(progress)
      .where(
        and(
          eq(progress.userId, req.userId),
          sql`${progress.state} <> 'new'`,
          sql`${progress.dueAt} < now() + interval '7 days'`,
        ),
      )
      .groupBy(dueDay)
      .orderBy(dueDay);
    const map = new Map(rows.map((x) => [x.day, x.n]));
    const out: { day: string; due: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const day = dayKey(new Date(Date.now() + i * 86_400_000));
      out.push({ day, due: map.get(day) ?? 0 });
    }
    return { days: out };
  });

  app.get('/stats/hardest', async (req) => {
    const rows = await getDb()
      .select({
        id: words.id,
        headword: words.headword,
        meaningZh: words.meaningZh,
        attempts: sql<number>`count(*)::int`,
        wrong: sql<number>`count(*) filter (where not ${reviews.correct})::int`,
        avgMs: sql<number | null>`avg(${reviews.responseMs})::float`,
      })
      .from(reviews)
      .innerJoin(words, eq(words.id, reviews.wordId))
      .where(eq(reviews.userId, req.userId))
      .groupBy(words.id)
      .having(sql`count(*) filter (where not ${reviews.correct}) > 0`)
      .orderBy(sql`count(*) filter (where not ${reviews.correct}) desc`, sql`avg(${reviews.responseMs}) desc nulls last`)
      .limit(20);
    return { words: rows };
  });

  app.get('/stats/themes', async (req) => {
    const rows = await getDb()
      .select({
        theme: sql<string>`coalesce(${words.theme}, 'other')`,
        attempts: sql<number>`count(*)::int`,
        correct: sql<number>`count(*) filter (where ${reviews.correct})::int`,
      })
      .from(reviews)
      .innerJoin(words, eq(words.id, reviews.wordId))
      .where(eq(reviews.userId, req.userId))
      .groupBy(sql`coalesce(${words.theme}, 'other')`);
    return { themes: rows.map((r) => ({ ...r, accuracy: r.attempts ? r.correct / r.attempts : null })) };
  });
}
