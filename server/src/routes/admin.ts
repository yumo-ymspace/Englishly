import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { getDb } from '../db.js';
import { normalize } from '../grader/grade.js';
import { acceptedAnswers, judgeCalls, words } from '../schema.js';
import { isTeacher } from '../teacher.js';

async function requireTeacher(req: FastifyRequest, reply: FastifyReply) {
  if (!(await isTeacher(req.userId))) return reply.code(403).send({ error: 'teacher_only' });
  return undefined;
}

const relationBody = z.object({
  relation: z.enum(['same', 'inflection', 'synonym', 'wrong']),
});

const listQuery = z.object({
  status: z.enum(['pending', 'unverified', 'all']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser);
  app.addHook('preHandler', requireTeacher);

  app.get('/admin/judge-calls', async (req) => {
    const query = listQuery.parse(req.query ?? {});
    const status = query.status ?? 'pending';
    const limit = query.limit ?? 50;
    const db = getDb();

    const where = status === 'all'
      ? undefined
      : status === 'unverified'
        ? eq(judgeCalls.verdict, 'unverified')
        : eq(judgeCalls.status, 'pending');

    const [calls, [counts]] = await Promise.all([
      db
        .select({
          id: judgeCalls.id,
          answerText: judgeCalls.answerText,
          exercise: judgeCalls.exercise,
          verdict: judgeCalls.verdict,
          confidence: judgeCalls.confidence,
          source: judgeCalls.source,
          status: judgeCalls.status,
          decided: judgeCalls.decided,
          createdAt: judgeCalls.createdAt,
          wordId: words.id,
          headword: words.headword,
          pos: words.pos,
          meaningZh: words.meaningZh,
          exampleEn: words.exampleEn,
        })
        .from(judgeCalls)
        .innerJoin(words, eq(words.id, judgeCalls.wordId))
        .where(where)
        .orderBy(desc(judgeCalls.createdAt))
        .limit(limit),
      db
        .select({
          pending: sql<number>`count(*) filter (where ${judgeCalls.status} = 'pending')::int`,
          confirmed: sql<number>`count(*) filter (where ${judgeCalls.status} = 'confirmed')::int`,
          corrected: sql<number>`count(*) filter (where ${judgeCalls.status} = 'corrected')::int`,
          unverified: sql<number>`count(*) filter (where ${judgeCalls.verdict} = 'unverified')::int`,
          total: sql<number>`count(*)::int`,
        })
        .from(judgeCalls),
    ]);

    return { calls, counts };
  });

  // A teacher's ruling becomes a rule: the same answer is graded without a model call
  // from then on, and the word's future answers get the same treatment.
  app.post('/admin/judge-calls/:id', async (req, reply) => {
    const id = Number((req.params as { id?: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'invalid_id' });
    const body = relationBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_body' });

    const db = getDb();
    const [call] = await db.select().from(judgeCalls).where(eq(judgeCalls.id, id));
    if (!call) return reply.code(404).send({ error: 'call_not_found' });

    const relation = body.data.relation;
    const status = relation === call.verdict ? 'confirmed' : 'corrected';
    const text = normalize(call.answerText);

    await db.transaction(async (tx) => {
      await tx
        .insert(acceptedAnswers)
        .values({ wordId: call.wordId, text, relation, source: 'teacher', createdBy: req.userId })
        .onConflictDoUpdate({
          target: [acceptedAnswers.wordId, acceptedAnswers.text],
          set: { relation, source: 'teacher', createdBy: req.userId },
        });
      await tx
        .update(judgeCalls)
        .set({ status, decided: relation, reviewedBy: req.userId, reviewedAt: new Date() })
        .where(eq(judgeCalls.id, id));
    });

    return { id, status, relation, text };
  });

  // Undo a ruling: the answer goes back to being judged by the model.
  app.delete('/admin/judge-calls/:id', async (req, reply) => {
    const id = Number((req.params as { id?: string }).id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'invalid_id' });
    const db = getDb();
    const [call] = await db.select().from(judgeCalls).where(eq(judgeCalls.id, id));
    if (!call) return reply.code(404).send({ error: 'call_not_found' });

    await db.transaction(async (tx) => {
      await tx
        .delete(acceptedAnswers)
        .where(and(
          eq(acceptedAnswers.wordId, call.wordId),
          eq(acceptedAnswers.text, normalize(call.answerText)),
          eq(acceptedAnswers.source, 'teacher'),
        ));
      await tx
        .update(judgeCalls)
        .set({ status: 'pending', decided: null, reviewedBy: null, reviewedAt: null })
        .where(eq(judgeCalls.id, id));
    });

    return { id, status: 'pending' };
  });
}
