import { eq } from 'drizzle-orm';
import { getDb } from './db.js';
import { users } from './schema.js';

// The teaching account is configured, not stored: a comma-separated list of usernames.
// Empty means the review panel is closed to everyone.
export function teacherUsernames(): string[] {
  return (process.env.TEACHER_USERNAMES ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
}

export function isTeacherName(username: string): boolean {
  return teacherUsernames().includes(username.toLowerCase());
}

export async function isTeacher(userId: number): Promise<boolean> {
  if (teacherUsernames().length === 0) return false;
  const [row] = await getDb().select({ username: users.username }).from(users).where(eq(users.id, userId));
  return row ? isTeacherName(row.username) : false;
}
