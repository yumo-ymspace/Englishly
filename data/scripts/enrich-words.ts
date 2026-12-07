import { createReadStream, readFileSync, writeFileSync } from 'node:fs';

interface RawRow {
  headword: string;
  altForms: string[];
  tier: number;
  note: string;
}

interface Enriched extends RawRow {
  pos: string | null;
  ipa: string | null;
  meaningZh: string | null;
  inflections: string[];
  exampleEn: string | null;
  exampleZh: string | null;
  exampleSource: 'ai-draft' | null;
  flags: string[];
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let fields: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { fields.push(cur); cur = ''; }
    else if (c === '\n') { fields.push(cur); rows.push(fields); fields = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || fields.length) { fields.push(cur); rows.push(fields); }
  return rows;
}

const raw = parseCsv(readFileSync(new URL('../words_raw.csv', import.meta.url), 'utf8'))
  .slice(1)
  .filter((r) => r[0])
  .map<RawRow>((r) => ({
    headword: r[0],
    altForms: r[1] ? r[1].split('|') : [],
    tier: Number(r[2]),
    note: r[3] ?? '',
  }));

const needed = new Set<string>();
for (const r of raw) {
  needed.add(r.headword.toLowerCase());
  for (const a of r.altForms) needed.add(a.toLowerCase());
}

type Dict = Record<string, string>;
const dict = new Map<string, Dict>();

await new Promise<void>((resolve) => {
  const stream = createReadStream(new URL('../source/ecdict.csv', import.meta.url), { encoding: 'utf8' });
  let buf = '';
  let header: string[] | null = null;
  stream.on('data', (chunk: string) => {
    buf += chunk;
    const cut = lastRowBoundary(buf);
    if (cut < 0) return;
    const rows = parseCsv(buf.slice(0, cut));
    buf = buf.slice(cut);
    for (const f of rows) {
      if (!header) { header = f; continue; }
      const key = f[0]?.toLowerCase();
      if (!key || !needed.has(key)) continue;
      const rec = Object.fromEntries(header.map((h, i) => [h, f[i] ?? ''])) as Dict;
      if (!dict.has(key)) dict.set(key, rec);
    }
  });
  stream.on('end', () => {
    if (buf.trim() && header) {
      for (const f of parseCsv(buf)) {
        const key = f[0]?.toLowerCase();
        if (key && needed.has(key) && !dict.has(key)) {
          dict.set(key, Object.fromEntries(header.map((h, i) => [h, f[i] ?? ''])) as Dict);
        }
      }
    }
    resolve();
  });
});

function lastRowBoundary(s: string): number {
  let q = false;
  let last = -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') q = !q;
    else if (s[i] === '\n' && !q) last = i + 1;
  }
  return last;
}

const POS_RE = /^([a-z]+(?:\/[a-z]+)?\.)\s*(.*)$/i;

function cleanMeaning(translation: string) {
  const lines = translation
    .replace(/\\r/g, '')
    .split(/\\n|\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('['));
  const senses: { pos: string; text: string }[] = [];
  for (const line of lines) {
    const m = POS_RE.exec(line);
    const pos = m ? m[1] : '';
    const body = (m ? m[2] : line).split(/[,;，；]/).map((s) => s.trim()).filter(Boolean).slice(0, 4).join('；');
    if (body) senses.push({ pos, text: body });
  }
  return senses;
}

const normalizeIpa = (p: string) =>
  p ? `/${p.replace(/ә/g, 'ə').replace(/'/g, 'ˈ').replace(/ʌ/g, 'ʌ').trim()}/` : null;

const out: Enriched[] = raw.map((r) => {
  const flags: string[] = [];
  const hit = dict.get(r.headword.toLowerCase());
  let pos: string | null = null;
  let meaningZh: string | null = null;
  let ipa: string | null = null;
  const inflections: string[] = [];

  if (!hit) {
    flags.push('not_in_ecdict');
  } else {
    const senses = cleanMeaning(hit.translation ?? '');
    if (senses.length) {
      const top = senses.slice(0, 2);
      pos = top[0].pos.replace(/\.$/, '') || null;
      meaningZh = top.map((s) => (s.pos ? `${s.pos} ${s.text}` : s.text)).join('\n');
      if (new Set(senses.map((s) => s.pos)).size > 1) flags.push('multiple_pos');
      if (senses.length > 2) flags.push('many_senses');
    } else flags.push('no_meaning');
    ipa = normalizeIpa(hit.phonetic ?? '');
    if (!ipa) flags.push('no_ipa');
    for (const part of (hit.exchange ?? '').split('/')) {
      const v = part.split(':')[1];
      if (v && v.toLowerCase() !== r.headword.toLowerCase()) inflections.push(v);
    }
  }
  if (r.note.includes('abbrev')) flags.push('abbreviation');
  if (r.note.includes('slash_pair')) flags.push('slash_pair');

  return {
    ...r,
    pos,
    ipa,
    meaningZh,
    inflections: [...new Set(inflections)],
    exampleEn: null,
    exampleZh: null,
    exampleSource: null,
    flags,
  };
});

writeFileSync(new URL('../words_enriched.json', import.meta.url), JSON.stringify(out, null, 1), 'utf8');

const count = (f: string) => out.filter((w) => w.flags.includes(f)).length;
console.log('words:', out.length);
console.log('not in ECDICT:', count('not_in_ecdict'), '| no meaning:', count('no_meaning'), '| no ipa:', count('no_ipa'));
console.log('multiple pos:', count('multiple_pos'), '| many senses:', count('many_senses'));
console.log('missing from ECDICT:', out.filter((w) => w.flags.includes('not_in_ecdict')).map((w) => w.headword).join(', '));
