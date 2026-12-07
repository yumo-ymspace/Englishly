import { getDb } from '../db.js';
import { words } from '../schema.js';
import { buildGlossIndex, siblingsOf } from './gloss.js';

let cached: Map<string, string[]> | null = null;

/** The word list is static, so the index is built once per process. */
export async function getGlossIndex(): Promise<Map<string, string[]>> {
  if (cached) return cached;
  const rows = await getDb()
    .select({ headword: words.headword, meaningZh: words.meaningZh })
    .from(words);
  cached = buildGlossIndex(rows);
  return cached;
}

export async function getSiblings(word: { headword: string; meaningZh: string }): Promise<string[]> {
  return siblingsOf(await getGlossIndex(), word);
}

export function resetGlossIndex(): void {
  cached = null;
}
