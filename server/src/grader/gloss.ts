// Chinese gloss index: which headwords claim the same sense.
// Built once at boot from the word list; 3.1k words fit in memory easily.

const POS_PREFIX = /^[a-z]+\.?\s*/i;
const SPLIT = /[；;,，、/]+/;

export function glossTokens(meaningZh: string): string[] {
  const out: string[] = [];
  for (const line of meaningZh.split('\n')) {
    for (const part of line.replace(POS_PREFIX, '').split(SPLIT)) {
      const token = part.trim();
      if (token) out.push(token);
    }
  }
  return [...new Set(out)];
}

export function buildGlossIndex(rows: Array<{ headword: string; meaningZh: string }>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const row of rows) {
    for (const token of glossTokens(row.meaningZh)) {
      const list = index.get(token);
      if (list) {
        if (!list.includes(row.headword)) list.push(row.headword);
      } else {
        index.set(token, [row.headword]);
      }
    }
  }
  return index;
}

/** Other headwords that share at least one sense with this word. */
export function siblingsOf(
  index: Map<string, string[]>,
  word: { headword: string; meaningZh: string },
  limit = 40,
): string[] {
  const out = new Set<string>();
  for (const token of glossTokens(word.meaningZh)) {
    for (const headword of index.get(token) ?? []) {
      if (headword !== word.headword) out.add(headword);
    }
  }
  return [...out].slice(0, limit);
}

export function ambiguity(
  index: Map<string, string[]>,
  word: { headword: string; meaningZh: string },
): number {
  return siblingsOf(index, word, 10_000).length;
}
