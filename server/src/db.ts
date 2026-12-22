import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

let pool: pg.Pool | undefined;
let instance: ReturnType<typeof createDb> | undefined;

function createDb(p: pg.Pool) {
  return drizzle(p, { schema });
}

export function getDb() {
  if (instance) return instance;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Set it in server/.env locally, or in the Vercel project environment variables when deployed.',
    );
  }
  pool = new pg.Pool({
    connectionString: url,
    // Fail after 5s instead of hanging until the platform kills the function
    // (an opaque HTML 500 for clients) when the database is unreachable from
    // the deployment, e.g. a firewall silently dropping packets. Must stay
    // well under the function's duration limit (10s by default on Hobby).
    connectionTimeoutMillis: 5_000,
    // pg's default idle timeout (10s) drops the connection while the learner is
    // reading a question, so the next page pays a fresh TLS+auth handshake
    // (~1s against a remote database). Keep warm connections longer; pools are
    // per function instance and die with it anyway.
    idleTimeoutMillis: 60_000,
  });
  instance = createDb(pool);
  return instance;
}

export async function closeDb() {
  await pool?.end();
  pool = undefined;
  instance = undefined;
}
