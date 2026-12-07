import { describe, expect, it } from 'vitest';
import { ambiguity, buildGlossIndex, glossTokens, siblingsOf } from './gloss.js';

describe('glossTokens', () => {
  it('splits lines, senses and strips the part of speech', () => {
    expect(glossTokens('v. 放弃\n遗弃')).toEqual(['放弃', '遗弃']);
    expect(glossTokens('n. 能力；才能')).toEqual(['能力', '才能']);
  });

  it('drops duplicates', () => {
    expect(glossTokens('重要的；重要的')).toEqual(['重要的']);
  });

  it('handles glosses without a part of speech', () => {
    expect(glossTokens('上午；午前')).toEqual(['上午', '午前']);
  });
});

describe('gloss index', () => {
  const rows = [
    { headword: 'abandon', meaningZh: 'v. 放弃' },
    { headword: 'quit', meaningZh: 'v. 放弃；离开' },
    { headword: 'desert', meaningZh: 'v. 抛弃；放弃' },
    { headword: 'ability', meaningZh: 'n. 能力' },
  ];
  const index = buildGlossIndex(rows);

  it('maps a token to every headword that claims it', () => {
    expect(index.get('放弃')).toEqual(['abandon', 'quit', 'desert']);
  });

  it('lists siblings but not the word itself', () => {
    const siblings = siblingsOf(index, rows[0]!);
    expect(siblings.sort()).toEqual(['desert', 'quit']);
  });

  it('returns no siblings for an isolated word', () => {
    expect(siblingsOf(index, rows[3]!)).toEqual([]);
  });

  it('reports ambiguity as a count', () => {
    expect(ambiguity(index, rows[0]!)).toBe(2);
    expect(ambiguity(index, rows[3]!)).toBe(0);
  });

  it('caps the sibling list', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ headword: `w${i}`, meaningZh: 'v. 放弃' }));
    expect(siblingsOf(buildGlossIndex(many), many[0]!, 5)).toHaveLength(5);
  });
});
