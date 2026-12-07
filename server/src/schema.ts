import {
  pgTable, pgEnum, serial, bigserial, text, integer, real, boolean,
  timestamp, primaryKey, index, uniqueIndex,
} from 'drizzle-orm/pg-core';

export const wordState = pgEnum('word_state', ['new', 'learning', 'review', 'relearning']);

export const words = pgTable('words', {
  id: serial('id').primaryKey(),
  headword: text('headword').notNull().unique(),
  pos: text('pos'),
  ipa: text('ipa'),
  meaningZh: text('meaning_zh').notNull(),
  exampleEn: text('example_en'),
  exampleZh: text('example_zh'),
  theme: text('theme'),
  freqRank: integer('freq_rank'),
  // 0 = compulsory-education word (no star), 1 = required (*), 2 = selective-required (**)
  tier: integer('tier').notNull().default(0),
  altForms: text('alt_forms'),
  // inflected forms from the dictionary, separated by |, used for answer checking
  inflections: text('inflections'),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name'),
  dailyNewLimit: integer('daily_new_limit').notNull().default(10),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const progress = pgTable('progress', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  wordId: integer('word_id').notNull().references(() => words.id),
  state: wordState('state').notNull().default('new'),
  stability: real('stability'),
  difficulty: real('difficulty'),
  dueAt: timestamp('due_at', { withTimezone: true }),
  lastReviewAt: timestamp('last_review_at', { withTimezone: true }),
  reps: integer('reps').notNull().default(0),
  lapses: integer('lapses').notNull().default(0),
  correctStreak: integer('correct_streak').notNull().default(0),
  distinctDaysCorrect: integer('distinct_days_correct').notNull().default(0),
  totalAttempts: integer('total_attempts').notNull().default(0),
  attemptsToLearn: integer('attempts_to_learn'),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }),
  learntAt: timestamp('learnt_at', { withTimezone: true }),
  isLeech: boolean('is_leech').notNull().default(false),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.wordId] }),
  dueIdx: index('idx_progress_due').on(t.userId, t.dueAt),
}));

export const reviews = pgTable('reviews', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  wordId: integer('word_id').notNull().references(() => words.id),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
  questionType: text('question_type').notNull(),
  correct: boolean('correct').notNull(),
  responseMs: integer('response_ms'),
  stateBefore: wordState('state_before'),
  stabilityAfter: real('stability_after'),
  // What the learner actually typed, and how it was graded — the audit trail for
  // rule-first grading and the source of teacher-confirmed answers.
  answerText: text('answer_text'),
  verdict: text('verdict'),
  hinted: boolean('hinted').notNull().default(false),
}, (t) => ({
  userTimeIdx: index('idx_reviews_user_time').on(t.userId, t.reviewedAt),
}));

// Answers a teacher has ruled on. Checked before the judge, so a settled answer never
// costs a model call again. relation 'wrong' records a known-wrong answer.
export const acceptedAnswers = pgTable('accepted_answers', {
  id: serial('id').primaryKey(),
  wordId: integer('word_id').notNull().references(() => words.id),
  text: text('text').notNull(),
  relation: text('relation').notNull(),
  source: text('source').notNull(),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex('uniq_accepted_answer').on(t.wordId, t.text),
}));

// Every model judgement, including the ones that came back unverified. Nothing here
// affects scheduling; it is the teacher's queue.
export const judgeCalls = pgTable('judge_calls', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  wordId: integer('word_id').notNull().references(() => words.id),
  answerText: text('answer_text').notNull(),
  exercise: text('exercise').notNull(),
  verdict: text('verdict').notNull(),
  confidence: real('confidence'),
  source: text('source').notNull(),
  // pending | confirmed | corrected | rejected
  status: text('status').notNull().default('pending'),
  decided: text('decided'),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  statusIdx: index('idx_judge_calls_status').on(t.status, t.createdAt),
}));

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
