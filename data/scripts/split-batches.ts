import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const words = JSON.parse(readFileSync(new URL('../words_enriched.json', import.meta.url), 'utf8')) as Array<{
  headword: string;
  pos: string | null;
  meaningZh: string | null;
  inflections: string[];
}>;

const SIZE = 260;
const dir = new URL('../examples/', import.meta.url);
mkdirSync(dir, { recursive: true });

let batches = 0;
for (let i = 0; i < words.length; i += SIZE) {
  const slice = words.slice(i, i + SIZE).map((w) => ({
    headword: w.headword,
    pos: w.pos,
    meaningZh: w.meaningZh,
    inflections: w.inflections,
  }));
  const n = String(batches + 1).padStart(2, '0');
  writeFileSync(new URL(`in-${n}.json`, dir), JSON.stringify(slice, null, 1), 'utf8');
  batches++;
}
console.log('batches:', batches, 'size:', SIZE);
