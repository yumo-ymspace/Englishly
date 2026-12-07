import { readFileSync, writeFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const FIRST = 73;
const LAST = 136;

const data = new Uint8Array(readFileSync(new URL('../source/curriculum-standard-2025.pdf', import.meta.url)));
const doc = await getDocument({ data, useSystemFonts: true }).promise;
console.log('pages', doc.numPages);

const out: string[] = [];
for (let n = FIRST; n <= Math.min(LAST, doc.numPages); n++) {
  const page = await doc.getPage(n);
  const content = await page.getTextContent();
  let line = '';
  const lines: string[] = [];
  for (const item of content.items as Array<{ str: string; hasEOL?: boolean }>) {
    line += item.str;
    if (item.hasEOL) {
      lines.push(line);
      line = '';
    }
  }
  if (line) lines.push(line);
  out.push(`=== PAGE ${n} ===`, ...lines);
}
writeFileSync(new URL('../source/appendix2.txt', import.meta.url), out.join('\n'), 'utf8');
console.log('lines', out.length);
