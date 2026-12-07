import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { closeDb, getDb } from '../db.js';
import { words } from '../schema.js';

const file = new URL('../../../data/words.json', import.meta.url);
const rows = JSON.parse(readFileSync(file, 'utf8')) as Array<{
  headword: string;
  pos: string | null;
  ipa: string | null;
  meaningZh: string;
  exampleEn: string | null;
  exampleZh: string | null;
  tier: number;
  altForms: string | null;
  inflections: string | null;
}>;

const db = getDb();
for (let i = 0; i < rows.length; i += 500) {
  await db
    .insert(words)
    .values(rows.slice(i, i + 500))
    .onConflictDoUpdate({
      target: words.headword,
      set: {
        pos: sql`excluded.pos`,
        ipa: sql`excluded.ipa`,
        meaningZh: sql`excluded.meaning_zh`,
        exampleEn: sql`excluded.example_en`,
        exampleZh: sql`excluded.example_zh`,
        tier: sql`excluded.tier`,
        altForms: sql`excluded.alt_forms`,
        inflections: sql`excluded.inflections`,
      },
    });
}
console.log(`Seeded ${rows.length} words.`);
await closeDb();
