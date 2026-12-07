import { readFileSync, writeFileSync } from 'node:fs';

const text = readFileSync(new URL('../source/appendix2.txt', import.meta.url), 'utf8');
const lines = text.split(/\r?\n/);

const end = lines.findIndex((l) => l.startsWith('=== PAGE 133 ==='));
const start = lines.findIndex((l) => l.trim() === 'A');
if (start < 0 || end < 0) throw new Error('Could not locate the word list boundaries');

const isNoise = (l: string) =>
  l.startsWith('=== PAGE') || /[\uFFFD\u3000-\u9FFF\uFF00-\uFFEF]/.test(l) || l.trim() === '';

const headings = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
let nextHeading = 0;

interface Row {
  headword: string;
  altForms: string[];
  tier: number;
  note: string;
  raw: string;
}

const rows: Row[] = [];
const rejected: string[] = [];

for (const rawLine of lines.slice(start, end)) {
  if (isNoise(rawLine)) continue;
  const raw = rawLine.trim();

  if (raw.length === 1 && raw === headings[nextHeading]) {
    nextHeading++;
    continue;
  }

  const stars = (raw.match(/\*/g) ?? []).length;
  let rest = raw.replace(/\*/g, '').replace(/[\u2019\u2018]/g, "'").trim();
  const notes: string[] = [];
  const alts: string[] = [];

  if (stars > 2) notes.push('too_many_stars');

  rest = rest.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    const t = inner.trim();
    if (t.startsWith('=')) notes.push(`abbrev:${t.slice(1).trim()}`);
    else if (/^(to|on|of|in|at|for|with|about|from)$/i.test(t)) notes.push(`collocation:${t}`);
    else alts.push(t);
    return '';
  });
  rest = rest.replace(/\s+/g, ' ').trim();

  if (rest.includes('/')) {
    const [first, ...others] = rest.split('/').map((s) => s.trim());
    notes.push('slash_pair');
    alts.push(...others);
    rest = first;
  }

  if (!rest || !/^[A-Za-z\u00C0-\u00FF][A-Za-z\u00C0-\u00FF.'\- ]*$/.test(rest)) {
    rejected.push(raw);
    continue;
  }

  rows.push({ headword: rest, altForms: alts, tier: Math.min(stars, 2), note: notes.join(';'), raw });
}

const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const csv = [
  'headword,alt_forms,tier,note,raw',
  ...rows.map((r) => [r.headword, r.altForms.join('|'), r.tier, r.note, r.raw].map((v) => esc(String(v))).join(',')),
].join('\n');
writeFileSync(new URL('../words_raw.csv', import.meta.url), csv + '\n', 'utf8');

const byTier = [0, 1, 2].map((t) => rows.filter((r) => r.tier === t).length);
const seen = new Map<string, number>();
for (const r of rows) seen.set(r.headword, (seen.get(r.headword) ?? 0) + 1);
const dupes = [...seen].filter(([, n]) => n > 1).map(([w]) => w);

console.log('headings consumed:', nextHeading, '/ 26');
console.log('rows:', rows.length, '| tier 0/1/2:', byTier.join('/'), '(expected 1600/500/1000)');
console.log('duplicates:', dupes.length ? dupes.join(', ') : 'none');
console.log('rejected lines:', rejected.length ? rejected.join(' | ') : 'none');
console.log('flagged:', rows.filter((r) => r.note).map((r) => `${r.raw} -> ${r.note}`).join('\n  '));
