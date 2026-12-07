import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const want = new Set(['abandon', 'ability', 'analyse', 'colour', 'go', 'be', 'a', 'ai', 'kung fu', 'o\'clock']);
const file = createReadStream(new URL('../source/ecdict.csv', import.meta.url), { encoding: 'utf8' });
let buf = '';
let header: string[] = [];
let n = 0;
file.on('data', (chunk: string) => {
  buf += chunk;
  let start = 0;
  for (;;) {
    const row = readRow(buf, start);
    if (!row) break;
    start = row.end;
    if (!header.length) header = row.fields;
    else {
      const rec = Object.fromEntries(header.map((h, i) => [h, row.fields[i] ?? '']));
      if (want.has(rec.word.toLowerCase())) {
        console.log('---', rec.word);
        console.log('phonetic:', rec.phonetic);
        console.log('pos:', rec.pos);
        console.log('translation:', JSON.stringify(rec.translation).slice(0, 240));
        console.log('tag:', rec.tag, 'frq:', rec.frq, 'collins:', rec.collins, 'exchange:', rec.exchange);
        n++;
      }
    }
  }
  buf = buf.slice(start);
});
file.on('end', () => console.log('matched', n));

function readRow(s: string, i: number): { fields: string[]; end: number } | null {
  const fields: string[] = [];
  let cur = '';
  let q = false;
  for (let p = i; p < s.length; p++) {
    const c = s[p];
    if (q) {
      if (c === '"') {
        if (s[p + 1] === '"') { cur += '"'; p++; }
        else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { fields.push(cur); cur = ''; }
    else if (c === '\n') { fields.push(cur); return { fields, end: p + 1 }; }
    else if (c !== '\r') cur += c;
  }
  return null;
}
