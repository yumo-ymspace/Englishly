import { eq } from 'drizzle-orm';
import { hashPassword } from '../auth.js';
import { closeDb, getDb } from '../db.js';
import { sessions, users } from '../schema.js';

const [username, newPassword] = process.argv.slice(2);
if (!username || !newPassword || newPassword.length < 6) {
  console.error('Usage: npm run reset-password -- <username> <new-password (min 6 chars)>');
  process.exit(1);
}

const db = getDb();
const [user] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
if (!user) {
  console.error(`No such user: ${username}`);
  await closeDb();
  process.exit(1);
}
await db.update(users).set({ passwordHash: await hashPassword(newPassword) }).where(eq(users.id, user.id));
await db.delete(sessions).where(eq(sessions.userId, user.id));
console.log(`Password reset for ${username}. Existing sessions were signed out.`);
await closeDb();
