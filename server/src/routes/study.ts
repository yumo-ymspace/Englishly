import { and, asc, desc, eq, isNull, lte, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { getDb } from '../db.js';
import { applyAnswer, emptyProgress, type ProgressSnapshot } from '../engine/engine.js';
import { clozeAnswer, gradeAnswer, splitList, type AcceptedAnswer, type GradeResult } from '../grader/grade.js';
import { getSiblings } from '../grader/gloss-cache.js';
import { judgeFromEnv, type Judge } from '../judge/judge.js';
import { acceptedAnswers, judgeCalls, progress, reviews, users, words } from '../schema.js';

const reviewBody = z.object({
  wordId: z.number().int(),
  questionType: z.enum(['mcq', 'typing', 'cloze', 'listen', 'synonym']),
  // Free-text answers are graded here; multiple choice sends the verdict it already knows.
  answer: z.string().trim().max(120).optional(),
  correct: z.boolean().optional(),
  hintUsed: z.boolean().optional(),
  responseMs: z.number().int().min(0).max(600_000).nullable().optional(),
});

const placementBody = z.object({ knownWordIds: z.array(z.number().int()).max(3500) });

let judgeInstance: Judge | null | undefined;

function getJudge(): Judge | null {
  if (judgeInstance === undefined) judgeInstance = judgeFromEnv();
  return judgeInstance;
}

async function teacherRules(wordId: number): Promise<AcceptedAnswer[]> {
  const rows = await getDb()
    .select({ text: acceptedAnswers.text, relation: acceptedAnswers.relation })
    .from(acceptedAnswers)
    .where(eq(acceptedAnswers.wordId, wordId));
  return rows as AcceptedAnswer[];
}



export async function studyRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser);

  app.get('/queue', async (req) => {
    const db = getDb();
    const now = new Date();
    const startOfToday = sql`(date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')`;

    // These reads are independent, and each one costs a database round trip, so
    // they run together instead of adding their latencies up one after another.
    // Only the fresh-word pick depends on the count of today's new words.
    const [[user], due, [{ n: newToday }], pool] = await Promise.all([
      db.select().from(users).where(eq(users.id, req.userId)),
      db
        .select({ word: words, progress })
        .from(progress)
        .innerJoin(words, eq(words.id, progress.wordId))
        .where(and(eq(progress.userId, req.userId), ne(progress.state, 'new'), lte(progress.dueAt, now)))
        // Reviews come back in a fresh order every session rather than always
        // oldest-due-first, which walks the same words in the same sequence.
        .orderBy(sql`random()`)
        .limit(300),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(progress)
        .where(and(eq(progress.userId, req.userId), sql`${progress.firstSeenAt} >= ${startOfToday}`)),
      db
        .select({ id: words.id, headword: words.headword, pos: words.pos, meaningZh: words.meaningZh })
        .from(words)
        .orderBy(sql`random()`)
        .limit(300),
    ]);

    const remaining = Math.max(0, user.dailyNewLimit - newToday);
    const fresh = remaining === 0
      ? []
      : await db
          .select({ word: words })
          .from(words)
          .leftJoin(progress, and(eq(progress.wordId, words.id), eq(progress.userId, req.userId)))
          .where(isNull(progress.wordId))
          // Still working outward from the compulsory words, but which ones you get
          // on a given day is random instead of the next ten in list order.
          .orderBy(asc(words.tier), sql`random()`)
          .limit(remaining);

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
    const { wordId, questionType, responseMs = null } = body.data;
    const hintUsed = body.data.hintUsed ?? false;
    const db = getDb();
    const now = new Date();

    const [word] = await db.select().from(words).where(eq(words.id, wordId));
    if (!word) return reply.code(404).send({ error: 'word_not_found' });

    let correct: boolean;
    let hinted = hintUsed;
    let graded: GradeResult | null = null;

    if (body.data.answer !== undefined) {
      const excludeTarget = questionType === 'synonym';
      const expectedForm = questionType === 'cloze' && word.exampleEn
        ? clozeAnswer(word.exampleEn, [word.headword, ...splitList(word.altForms), ...splitList(word.inflections)])
        : null;
      const [siblings, accepted] = await Promise.all([getSiblings(word), teacherRules(wordId)]);
      graded = await gradeAnswer(word, body.data.answer, {
        siblings,
        accepted,
        hintUsed,
        expectedForm,
        excludeTarget,
        judge: getJudge(),
        exercise: questionType,
      });

      // Every model judgement is kept for the teacher, including unverified ones.
      if (graded.source === 'judge' && graded.judge) {
        await db.insert(judgeCalls).values({
          userId: req.userId,
          wordId,
          answerText: body.data.answer,
          exercise: questionType,
          verdict: graded.verdict,
          confidence: graded.judge.confidence,
          source: graded.judge.name,
        });
      }

      if (graded.verdict === 'unverified') {
        // The judge could not decide. Record nothing against the learner.
        return {
          unverified: true,
          state: null,
          dueAt: null,
          becameLearnt: false,
          isLeech: false,
          lapses: 0,
          correct: false,
          credited: false,
          requeue: true,
          relation: graded.verdict,
          target: graded.target,
          note: graded.note,
        };
      }
      correct = graded.correct;
      hinted = graded.hinted;
    } else if (body.data.correct !== undefined) {
      correct = body.data.correct;
    } else {
      return reply.code(400).send({ error: 'missing_answer' });
    }

    // The inverse exercise grades meaning, not the target, so it never moves the schedule.
    if (questionType === 'synonym') {
      const [row] = await db
        .select()
        .from(progress)
        .where(and(eq(progress.userId, req.userId), eq(progress.wordId, wordId)));
      await db.insert(reviews).values({
        userId: req.userId,
        wordId,
        reviewedAt: now,
        questionType,
        correct,
        responseMs,
        stateBefore: row?.state ?? null,
        answerText: body.data.answer ?? null,
        verdict: graded?.verdict ?? null,
        hinted: false,
      });
      return {
        state: row?.state ?? null,
        dueAt: row?.dueAt ?? null,
        becameLearnt: false,
        isLeech: row?.isLeech ?? false,
        lapses: row?.lapses ?? 0,
        correct,
        credited: false,
        requeue: graded?.requeue ?? true,
        relation: graded?.verdict ?? 'wrong',
        target: word.headword,
        note: graded?.note ?? null,
      };
    }

    const result = await db.transaction(async (tx) => {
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
      const r = applyAnswer(prev, { correct, responseMs, hinted }, now);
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
        answerText: body.data.answer ?? null,
        verdict: graded?.verdict ?? (correct ? 'same' : 'wrong'),
        hinted,
      });
      return r;
    });

    return {
      state: result.next.state,
      dueAt: result.next.dueAt,
      becameLearnt: result.becameLearnt,
      isLeech: result.next.isLeech,
      lapses: result.next.lapses,
      correct,
      credited: graded ? graded.credited : correct && !hinted,
      requeue: graded ? graded.requeue : !correct,
      relation: graded ? graded.verdict : correct ? 'same' : 'wrong',
      target: word.headword,
      note: graded?.note ?? null,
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
