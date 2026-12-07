import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

interface Enriched {
  headword: string;
  altForms: string[];
  tier: number;
  pos: string | null;
  ipa: string | null;
  meaningZh: string | null;
  inflections: string[];
  exampleEn: string | null;
  exampleZh: string | null;
  flags: string[];
}

interface ExampleOut {
  headword: string;
  exampleEn: string;
  exampleZh: string;
}

const dir = new URL('../', import.meta.url);
const words = JSON.parse(readFileSync(new URL('words_enriched.json', dir), 'utf8')) as Enriched[];

type WordOverride = Partial<Pick<Enriched, 'pos' | 'ipa' | 'meaningZh'>>;
const overrideUrl = new URL('word_overrides.json', dir);
const overrides = existsSync(overrideUrl)
  ? JSON.parse(readFileSync(overrideUrl, 'utf8')) as Record<string, WordOverride>
  : {};

const examples = new Map<string, ExampleOut>();
const exDir = new URL('examples/', dir);
if (existsSync(exDir)) {
  for (const f of readdirSync(exDir).filter((n) => /^out-\d+\.json$/.test(n))) {
    try {
      for (const e of JSON.parse(readFileSync(new URL(f, exDir), 'utf8')) as ExampleOut[]) examples.set(e.headword, e);
    } catch {
      console.warn(`Skipping unreadable ${f}`);
    }
  }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const containsForm = (sentence: string, forms: string[]) =>
  forms.some((f) => f && new RegExp(`(?<![A-Za-z])${esc(f)}(?![A-Za-z])`, 'i').test(sentence));

const problems: { headword: string; issues: string[] }[] = [];
const seen = new Set<string>();

for (const w of words) {
  const override = overrides[w.headword];
  if (override) {
    Object.assign(w, override);
    w.flags = w.flags.filter((f) =>
      (f !== 'no_meaning' || !w.meaningZh) && (f !== 'no_ipa' || !w.ipa));
  }
  const ex = examples.get(w.headword);
  if (ex) {
    w.exampleEn = ex.exampleEn;
    w.exampleZh = ex.exampleZh;
  }
  const issues = [...w.flags];
  if (seen.has(w.headword)) issues.push('duplicate_headword');
  seen.add(w.headword);
  if (!w.meaningZh) issues.push('missing_meaning');
  if (!w.ipa) issues.push('missing_ipa');
  if (!w.exampleEn) issues.push('missing_example');
  else if (!containsForm(w.exampleEn, [w.headword, ...w.altForms, ...w.inflections])) issues.push('example_lacks_headword');
  if (issues.length) problems.push({ headword: w.headword, issues });
}

const fatal = ['duplicate_headword', 'missing_meaning', 'missing_example', 'example_lacks_headword'];
const count = (k: string) => problems.filter((p) => p.issues.includes(k)).length;

console.log(`words: ${words.length} (expected about 3100)`);
console.log(`examples merged: ${examples.size}`);
for (const k of ['duplicate_headword', 'missing_meaning', 'missing_ipa', 'missing_example', 'example_lacks_headword', 'multiple_pos', 'many_senses']) {
  console.log(`  ${k}: ${count(k)}`);
}

writeFileSync(
  new URL('review_flags.csv', dir),
  ['headword,issues', ...problems.map((p) => `"${p.headword.replace(/"/g, '""')}",${p.issues.join('|')}`)].join('\n') + '\n',
  'utf8',
);

const blocking = problems.filter((p) => p.issues.some((i) => fatal.includes(i)));
if (blocking.length === 0) {
  const out = words.map((w) => ({
    headword: w.headword,
    pos: w.pos,
    ipa: w.ipa,
    meaningZh: w.meaningZh,
    exampleEn: w.exampleEn,
    exampleZh: w.exampleZh,
    tier: w.tier,
    altForms: w.altForms.join('|') || null,
    inflections: w.inflections.join('|') || null,
  }));
  writeFileSync(new URL('words.json', dir), JSON.stringify(out, null, 1), 'utf8');
  console.log('PASS: wrote words.json');
} else {
  console.log(`FAIL: ${blocking.length} words have blocking issues, words.json not written. See review_flags.csv`);
  process.exitCode = 1;
}
