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
    throw new Error('DATABASE_URL is not set. Add it to server/.env');
  }
  pool = new pg.Pool({ connectionString: url });
  instance = createDb(pool);
  return instance;
}

export async function closeDb() {
  await pool?.end();
  pool = undefined;
  instance = undefined;
}
